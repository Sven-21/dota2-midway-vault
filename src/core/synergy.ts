import type { CatalogFull, CatalogLite, InspectTarget } from '../types/schema';

export interface SynergyPartner {
  id: string;
  kind: 'antique' | 'souvenir' | 'item';
  count?: number;
  note?: string;
  noteEn?: string;
}

export interface SynergyRouteRef {
  heroId: string;
  routeId: string;
  routeName: string;
  routeNameEn: string;
}

export interface TargetSynergies {
  partnerSouvenirs: SynergyPartner[];
  linkedAntiques: SynergyPartner[];
  linkedItems: SynergyPartner[];
  routes: SynergyRouteRef[];
}

interface PartnerAccumulator {
  id: string;
  kind: 'antique' | 'souvenir' | 'item';
  count: number;
  score: number;
  note?: string;
  noteEn?: string;
  notePriority: number;
}

interface EntityBucket {
  partnerSouvenirs: Map<string, PartnerAccumulator>;
  linkedAntiques: Map<string, PartnerAccumulator>;
  linkedItems: Map<string, PartnerAccumulator>;
  routes: Map<string, SynergyRouteRef>;
}

interface SynergyIndex {
  souvenirs: Map<string, EntityBucket>;
  antiques: Map<string, EntityBucket>;
  items: Map<string, EntityBucket>;
}

const GENERIC_NOTE_RE = /基于主池梯队与高难样本推荐搭配|Recommended from main pool tier/i;
const MAX_PARTNERS = 8;
const MAX_ROUTES = 12;

const indexCache = new WeakMap<CatalogFull, { catalog: CatalogLite; index: SynergyIndex }>();

function emptySynergies(): TargetSynergies {
  return {
    partnerSouvenirs: [],
    linkedAntiques: [],
    linkedItems: [],
    routes: [],
  };
}

function getOrCreateBucket(map: Map<string, EntityBucket>, id: string): EntityBucket {
  let bucket = map.get(id);
  if (!bucket) {
    bucket = {
      partnerSouvenirs: new Map(),
      linkedAntiques: new Map(),
      linkedItems: new Map(),
      routes: new Map(),
    };
    map.set(id, bucket);
  }
  return bucket;
}

function upsertPartner(
  map: Map<string, PartnerAccumulator>,
  id: string,
  kind: 'antique' | 'souvenir' | 'item',
  opts: {
    count?: number;
    scoreDelta?: number;
    note?: string;
    noteEn?: string;
    notePriority?: number;
    keepMaxCount?: boolean;
  },
): void {
  const incomingCount = opts.count ?? 0;
  const incomingPriority = opts.notePriority ?? 0;
  const existing = map.get(id);
  if (!existing) {
    map.set(id, {
      id,
      kind,
      count: incomingCount,
      score: opts.scoreDelta ?? 0,
      note: opts.note,
      noteEn: opts.noteEn,
      notePriority: opts.note || opts.noteEn ? incomingPriority : -1,
    });
    return;
  }

  if (opts.keepMaxCount) {
    existing.count = Math.max(existing.count, incomingCount);
  } else {
    existing.count += incomingCount;
  }
  existing.score += opts.scoreDelta ?? 0;

  if ((opts.note || opts.noteEn) && incomingPriority >= existing.notePriority) {
    if (incomingPriority > existing.notePriority || !existing.note) {
      existing.note = opts.note ?? existing.note;
      existing.noteEn = opts.noteEn ?? existing.noteEn;
      existing.notePriority = incomingPriority;
    }
  }
}

function buildSynergyIndex(catalog: CatalogLite, catalogFull: CatalogFull): SynergyIndex {
  const index: SynergyIndex = {
    souvenirs: new Map(),
    antiques: new Map(),
    items: new Map(),
  };

  const validSouvenirs = new Set(catalog.souvenirs.map(s => s.id));
  const validAntiques = new Set([
    ...catalog.antiques.map(a => a.id),
    ...Object.keys(catalogFull.antiqueDetails),
  ]);
  const validItems = new Set([
    ...Object.keys(catalogFull.items),
    ...Object.keys(catalogFull.components),
  ]);

  const isSouvenir = (id: string) => validSouvenirs.has(id);
  const isAntique = (id: string) => validAntiques.has(id);
  const isItem = (id: string) => !validAntiques.has(id) && validItems.has(id);

  const linkSouvenirPair = (
    a: string,
    b: string,
    count: number,
    note?: string,
    noteEn?: string,
    isRouteCombo = false,
  ) => {
    if (!a || !b || a === b || !isSouvenir(a) || !isSouvenir(b)) return;
    const isGeneric = note ? GENERIC_NOTE_RE.test(note) : true;
    const priority = isGeneric ? 1 : isRouteCombo ? 4 : 3;
    const scoreDelta = (isRouteCombo ? 40 : 20) + Math.min(count, 5000) / 100;
    const bucketA = getOrCreateBucket(index.souvenirs, a);
    const bucketB = getOrCreateBucket(index.souvenirs, b);
    upsertPartner(bucketA.partnerSouvenirs, b, 'souvenir', {
      count,
      scoreDelta,
      note,
      noteEn,
      notePriority: priority,
      keepMaxCount: true,
    });
    upsertPartner(bucketB.partnerSouvenirs, a, 'souvenir', {
      count,
      scoreDelta,
      note,
      noteEn,
      notePriority: priority,
      keepMaxCount: true,
    });
  };

  const linkRoute = (bucket: EntityBucket, ref: SynergyRouteRef) => {
    const key = `${ref.heroId}:${ref.routeId}`;
    if (!bucket.routes.has(key)) {
      bucket.routes.set(key, ref);
    }
  };

  for (const [heroId, hd] of Object.entries(catalogFull.heroDetails)) {
    const routeById = new Map<string, SynergyRouteRef>();
    for (const route of hd.buildRoutes ?? []) {
      routeById.set(route.id, {
        heroId,
        routeId: route.id,
        routeName: route.name,
        routeNameEn: route.nameEn,
      });
    }

    // 1. Hero-level souvenir combos
    for (const combo of hd.souvenirCombos ?? []) {
      const [a, b] = combo.pair;
      linkSouvenirPair(a, b, combo.count ?? 0, combo.note, combo.noteEn, false);
    }

    // 2. Hero-level souvenir hints (highest-signal souvenir <-> antique <-> item links)
    for (const [sid, hint] of Object.entries(hd.souvenirHints ?? {})) {
      if (!isSouvenir(sid)) continue;
      const sBucket = getOrCreateBucket(index.souvenirs, sid);
      const hintRef = routeById.get(hint.recommendedRouteId);
      if (hintRef) linkRoute(sBucket, hintRef);

      const pAntiques = (hint.priorityAntiques ?? []).filter(isAntique);
      const pItems = (hint.priorityItems ?? []).filter(isItem);

      for (const aid of pAntiques) {
        const aBucket = getOrCreateBucket(index.antiques, aid);
        upsertPartner(sBucket.linkedAntiques, aid, 'antique', {
          count: 1,
          scoreDelta: 100,
          note: hint.summary,
          noteEn: hint.summaryEn,
          notePriority: 5,
        });
        upsertPartner(aBucket.partnerSouvenirs, sid, 'souvenir', {
          count: 1,
          scoreDelta: 100,
          note: hint.summary,
          noteEn: hint.summaryEn,
          notePriority: 5,
        });
        if (hintRef) linkRoute(aBucket, hintRef);
      }

      for (const iid of pItems) {
        const iBucket = getOrCreateBucket(index.items, iid);
        upsertPartner(sBucket.linkedItems, iid, 'item', {
          count: 1,
          scoreDelta: 100,
          note: hint.summary,
          noteEn: hint.summaryEn,
          notePriority: 5,
        });
        upsertPartner(iBucket.partnerSouvenirs, sid, 'souvenir', {
          count: 1,
          scoreDelta: 100,
          note: hint.summary,
          noteEn: hint.summaryEn,
          notePriority: 5,
        });
        if (hintRef) linkRoute(iBucket, hintRef);
      }

      for (const aid of pAntiques) {
        const aBucket = getOrCreateBucket(index.antiques, aid);
        for (const iid of pItems) {
          const iBucket = getOrCreateBucket(index.items, iid);
          upsertPartner(aBucket.linkedItems, iid, 'item', { count: 1, scoreDelta: 60 });
          upsertPartner(iBucket.linkedAntiques, aid, 'antique', { count: 1, scoreDelta: 60 });
        }
      }
    }

    // 3. Build routes: combos, key souvenirs, augment priority, and slot co-occurrence
    for (const route of hd.buildRoutes ?? []) {
      const ref: SynergyRouteRef = {
        heroId,
        routeId: route.id,
        routeName: route.name,
        routeNameEn: route.nameEn,
      };

      const routeAntiques = new Set<string>();
      const routeItems = new Set<string>();
      const allSlots = [
        ...route.stages.early,
        ...route.stages.antiques,
        ...route.stages.late,
      ];
      for (const slot of allSlots) {
        if (slot.kind === 'antique' && isAntique(slot.id)) {
          routeAntiques.add(slot.id);
        } else if (isAntique(slot.id)) {
          routeAntiques.add(slot.id);
        } else if (isItem(slot.id)) {
          routeItems.add(slot.id);
        }
      }

      const routeSouvenirs = new Set<string>();
      for (const sid of route.keySouvenirs ?? []) {
        if (isSouvenir(sid)) routeSouvenirs.add(sid);
      }
      for (const aug of route.augmentPriority ?? []) {
        if (isSouvenir(aug.souvenirId)) routeSouvenirs.add(aug.souvenirId);
      }
      for (const combo of route.bestCombos ?? []) {
        const [a, b] = combo.pair;
        linkSouvenirPair(a, b, combo.count ?? 0, combo.note, combo.noteEn, true);
        if (isSouvenir(a)) routeSouvenirs.add(a);
        if (isSouvenir(b)) routeSouvenirs.add(b);
      }

      for (const sid of routeSouvenirs) {
        const sBucket = getOrCreateBucket(index.souvenirs, sid);
        linkRoute(sBucket, ref);
        // 路线级关联作为补充权重，排在显式 souvenirHints 之后。
        for (const aid of routeAntiques) {
          const aBucket = getOrCreateBucket(index.antiques, aid);
          upsertPartner(sBucket.linkedAntiques, aid, 'antique', { count: 1, scoreDelta: 6 });
          upsertPartner(aBucket.partnerSouvenirs, sid, 'souvenir', { count: 1, scoreDelta: 6 });
        }
        for (const iid of routeItems) {
          const iBucket = getOrCreateBucket(index.items, iid);
          upsertPartner(sBucket.linkedItems, iid, 'item', { count: 1, scoreDelta: 4 });
          upsertPartner(iBucket.partnerSouvenirs, sid, 'souvenir', { count: 1, scoreDelta: 4 });
        }
      }

      for (const aid of routeAntiques) {
        const aBucket = getOrCreateBucket(index.antiques, aid);
        linkRoute(aBucket, ref);
        for (const iid of routeItems) {
          const iBucket = getOrCreateBucket(index.items, iid);
          upsertPartner(aBucket.linkedItems, iid, 'item', { count: 1, scoreDelta: 10 });
          upsertPartner(iBucket.linkedAntiques, aid, 'antique', { count: 1, scoreDelta: 10 });
        }
      }

      for (const iid of routeItems) {
        linkRoute(getOrCreateBucket(index.items, iid), ref);
      }
    }
  }

  return index;
}

function getIndex(catalog: CatalogLite, catalogFull: CatalogFull): SynergyIndex {
  const cached = indexCache.get(catalogFull);
  if (cached && cached.catalog === catalog) {
    return cached.index;
  }
  const index = buildSynergyIndex(catalog, catalogFull);
  indexCache.set(catalogFull, { catalog, index });
  return index;
}

function finalizePartners(map: Map<string, PartnerAccumulator>, limit = MAX_PARTNERS): SynergyPartner[] {
  return [...map.values()]
    .sort((a, b) => (b.score - a.score) || (b.count - a.count) || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map(item => {
      const out: SynergyPartner = { id: item.id, kind: item.kind };
      if (item.count > 0) out.count = item.count;
      if (item.note) out.note = item.note;
      if (item.noteEn) out.noteEn = item.noteEn;
      return out;
    });
}

export function getSynergiesForTarget(
  target: InspectTarget,
  catalog: CatalogLite,
  catalogFull: CatalogFull | null,
): TargetSynergies {
  if (!catalogFull) return emptySynergies();
  const index = getIndex(catalog, catalogFull);
  const bucket = target.kind === 'souvenir'
    ? index.souvenirs.get(target.id)
    : target.kind === 'antique'
      ? index.antiques.get(target.id)
      : index.items.get(target.id);
  if (!bucket) return emptySynergies();

  return {
    partnerSouvenirs: finalizePartners(bucket.partnerSouvenirs),
    linkedAntiques: finalizePartners(bucket.linkedAntiques),
    linkedItems: finalizePartners(bucket.linkedItems),
    routes: [...bucket.routes.values()].slice(0, MAX_ROUTES),
  };
}

export function countSynergiesForId(
  kind: 'antique' | 'souvenir',
  id: string,
  catalog: CatalogLite,
  catalogFull: CatalogFull | null,
): number {
  if (!catalogFull) return 0;
  const syn = getSynergiesForTarget({ kind, id }, catalog, catalogFull);
  return syn.partnerSouvenirs.length + syn.linkedAntiques.length + syn.linkedItems.length;
}
