import { chooseBuild, guideUrl } from '../core/guide';
import { copyTextSafe } from '../core/share';
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { pickList, pickName, pickText, t } from '../core/i18n';
import { classifyStyleTag, RichText, type EntityLookup } from '../core/richText';
import { getSynergiesForTarget } from '../core/synergy';
import type {
  AntiqueLite,
  BuildRoute,
  BuildSlot,
  CatalogFull,
  CatalogLite,
  HeroDetail,
  HeroLite,
  InspectTarget,
  Lang,
  SaveState,
  SouvenirBuildHint,
  SouvenirLite,
  SpriteRect,
} from '../types/schema';
import { FluidSprite, formatGold } from './CardTile';

export interface BuildRoutePanelProps {
  lang: Lang;
  hero: HeroLite;
  heroDetail: HeroDetail | null;
  catalog: CatalogLite;
  catalogFull: CatalogFull | null;
  state: SaveState;
  trackedRouteId: string | null;
  compact?: boolean;
  previewRouteId?: string | null;
  entities?: EntityLookup | null;
  onTrackRoute: (routeId: string | null) => void;
  onViewRoute?: (routeId: string) => void;
  onOpenRecipe?: (target: InspectTarget) => void;
  onInspect: (target: InspectTarget) => void;
  onStamp: (kind: 'antique' | 'souvenir', id: string) => void;
  onOpenOverlay: () => void;
}

interface ResolvedSlot {
  id: string;
  inspectKind: InspectTarget['kind'];
  isAntique: boolean;
  name: string;
  sprite?: SpriteRect;
  scrollCost?: number;
  totalCost?: number;
  note?: string;
  collected?: boolean;
}

function buildFallbackRoute(hero: HeroLite, detail: HeroDetail | null): BuildRoute | null {
  if (!detail && hero.antiques.length === 0) return null;
  const coreItems = detail?.coreItems ?? [];
  const flexItems = detail?.flexItems ?? [];
  const coreAntiques = coreItems.filter(item => item.isAntique);
  const earlyRegular = coreItems.filter(item => !item.isAntique).slice(0, 3);
  const antiqueIds = [...new Set([
    ...coreAntiques.map(item => item.id),
    ...hero.antiques,
  ])].slice(0, 4);
  const lateItems = [
    ...coreItems.filter(item => !item.isAntique),
    ...flexItems,
  ].slice(0, 6);

  if (earlyRegular.length === 0 && antiqueIds.length === 0 && lateItems.length === 0) {
    return null;
  }

  return {
    id: `${hero.id}__fallback_core`,
    name: t('zh', 'routes.fallbackCore'),
    nameEn: t('en', 'routes.fallbackCore'),
    tagline: detail?.buildNote || t('zh', 'routes.fallbackTagline'),
    taglineEn: detail?.buildNoteEn || t('en', 'routes.fallbackTagline'),
    playstyleTags: [],
    playstyleTagsEn: [],
    difficultyTag: t('zh', 'routes.fallbackDiff'),
    difficultyTagEn: t('en', 'routes.fallbackDiff'),
    keySouvenirs: (detail?.recommendedSouvenirs ?? []).slice(0, 6).map(item => item.id),
    stages: {
      early: earlyRegular.map(item => ({
        id: item.id,
        kind: item.isAntique ? 'antique' : 'item',
      })),
      antiques: antiqueIds.map(id => {
        return {
          id,
          kind: 'antique',
        };
      }),
      late: lateItems.map(item => ({
        id: item.id,
        kind: item.isAntique ? 'antique' : 'item',
      })),
    },
    augmentPriority: (detail?.coreAugments ?? []).slice(0, 4).map(aug => ({
      souvenirId: aug.souvenirId,
      name: aug.name,
      nameEn: aug.nameEn,
      desc: aug.desc ?? '',
      descEn: aug.descEn,
    })),
    bestCombos: (detail?.souvenirCombos ?? []).slice(0, 4).map(combo => ({
      pair: combo.pair,
      count: combo.count,
      note: combo.note,
      noteEn: combo.noteEn,
    })),
  };
}

function scoreRouteForSouvenirs(
  route: BuildRoute,
  selectedIds: string[],
  hints: Record<string, SouvenirBuildHint> | undefined,
): number {
  let score = 0;
  for (const id of selectedIds) {
    const hint = hints?.[id];
    if (hint && hint.recommendedRouteId === route.id) score += 100;
    if (route.keySouvenirs.includes(id)) score += 20;
    if (route.augmentPriority.some(aug => aug.souvenirId === id)) score += 12;
    if (route.bestCombos.some(combo => combo.pair[0] === id || combo.pair[1] === id)) score += 8;
  }
  return score;
}

export function BuildRoutePanel({
  lang,
  hero,
  heroDetail,
  catalog,
  catalogFull,
  state,
  trackedRouteId,
  compact = false,
  previewRouteId,
  onViewRoute,
  onOpenRecipe,
  entities = null,
  onTrackRoute,
  onInspect,
  onStamp,
  onOpenOverlay,
}: BuildRoutePanelProps): JSX.Element {
  const [selectedSouvenirs, setSelectedSouvenirs] = useState<string[]>([]);
  const [localRoute, setLocalRoute] = useState<string | null>(null);
  const setActiveRouteId = onViewRoute ?? setLocalRoute;
  const [showLate, setShowLate] = useState(false);
  const [matcherOpen, setMatcherOpen] = useState(false);
  const [manualCopy, setManualCopy] = useState('');
  const [copiedRouteId, setCopiedRouteId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
  }, []);

  const maps = useMemo(() => ({
    antiques: new Map<string, AntiqueLite>(catalog.antiques.map(item => [item.id, item])),
    souvenirs: new Map<string, SouvenirLite>(catalog.souvenirs.map(item => [item.id, item])),
  }), [catalog]);

  const ownedAntiques = useMemo(() => new Set(state.antiques), [state.antiques]);
  const ownedSouvenirs = useMemo(() => new Set(state.souvenirs), [state.souvenirs]);

  const hasNativeRoutes = Boolean(heroDetail?.buildRoutes && heroDetail.buildRoutes.length > 0);
  const routes = useMemo<BuildRoute[]>(() => {
    if (heroDetail?.buildRoutes && heroDetail.buildRoutes.length > 0) {
      return heroDetail.buildRoutes;
    }
    const fallback = buildFallbackRoute(hero, heroDetail);
    return fallback ? [fallback] : [];
  }, [hero, heroDetail]);

  const activeRoute = chooseBuild(routes, onViewRoute ? previewRouteId : localRoute ?? previewRouteId, trackedRouteId);
  const activeRouteId = activeRoute?.id;
  useEffect(() => {
    setSelectedSouvenirs([]);
    setLocalRoute(null);
  }, [hero.id]);
  useEffect(() => { setShowLate(false); }, [activeRouteId]);

  // Build interactive souvenir chips for "这局刷到了什么纪念品？"
  const chipSouvenirs = useMemo<SouvenirLite[]>(() => {
    const orderedIds: string[] = [];
    const seen = new Set<string>();
    const push = (id: string) => {
      if (!id || seen.has(id) || !maps.souvenirs.has(id)) return;
      seen.add(id);
      orderedIds.push(id);
    };
    if (heroDetail?.souvenirHints) {
      for (const id of Object.keys(heroDetail.souvenirHints)) push(id);
    }
    for (const route of routes) {
      for (const id of route.keySouvenirs) push(id);
    }
    if (heroDetail?.recommendedSouvenirs) {
      for (const rec of heroDetail.recommendedSouvenirs) push(rec.id);
    }
    return orderedIds
      .slice(0, 10)
      .map(id => maps.souvenirs.get(id))
      .filter((item): item is SouvenirLite => item !== undefined);
  }, [heroDetail, routes, maps.souvenirs]);

  const activeHints = useMemo<SouvenirBuildHint[]>(() => {
    if (!heroDetail?.souvenirHints || selectedSouvenirs.length === 0) return [];
    const out: SouvenirBuildHint[] = [];
    for (const id of selectedSouvenirs) {
      const hint = heroDetail.souvenirHints[id];
      if (hint) out.push(hint);
    }
    return out;
  }, [heroDetail?.souvenirHints, selectedSouvenirs]);

  // 选中纪念品芯片时，高亮三阶段路线图中强关联的古董与装备槽。
  const linkedSlotIds = useMemo<Set<string>>(() => {
    const ids = new Set<string>();
    if (selectedSouvenirs.length === 0) return ids;
    for (const sid of selectedSouvenirs) {
      const hint = heroDetail?.souvenirHints?.[sid];
      if (hint) {
        for (const aid of hint.priorityAntiques) ids.add(aid);
        for (const iid of hint.priorityItems) ids.add(iid);
      } else {
        const syn = getSynergiesForTarget({ kind: 'souvenir', id: sid }, catalog, catalogFull);
        for (const p of syn.linkedAntiques) ids.add(p.id);
        for (const p of syn.linkedItems) ids.add(p.id);
      }
    }
    return ids;
  }, [selectedSouvenirs, heroDetail?.souvenirHints, catalog, catalogFull]);

  const handleToggleSouvenirChip = (souvenirId: string) => {
    setSelectedSouvenirs(prev => {
      const exists = prev.includes(souvenirId);
      const next = exists
        ? prev.filter(id => id !== souvenirId)
        : prev.length >= 2
          ? [prev[1], souvenirId]
          : [...prev, souvenirId];

      if (next.length > 0 && routes.length > 0) {
        let best = routes[0];
        let bestScore = -1;
        for (const route of routes) {
          const score = scoreRouteForSouvenirs(route, next, heroDetail?.souvenirHints);
          if (score > bestScore) {
            best = route;
            bestScore = score;
          }
        }
        if (bestScore > 0) setActiveRouteId(best.id);
      }
      return next;
    });
  };

  useEffect(() => { setManualCopy(''); }, [activeRouteId]);
  const isTracked = Boolean(activeRoute && trackedRouteId === activeRoute.id);
  const isCopied = Boolean(activeRoute && copiedRouteId === activeRoute.id);

  const resolveSlot = (slot: BuildSlot): ResolvedSlot => {
    const antique = maps.antiques.get(slot.id);
    if (antique || slot.kind === 'antique') {
      return {
        id: slot.id,
        inspectKind: 'antique',
        isAntique: true,
        name: antique ? pickName(lang, antique) : slot.id,
        sprite: antique?.sprite,
        scrollCost: antique?.scrollCost,
        totalCost: antique?.totalCost,
        note: pickText(lang, slot.note, slot.noteEn),
        collected: ownedAntiques.has(slot.id),
      };
    }
    const item = catalogFull?.items[slot.id];
    const comp = catalogFull?.components[slot.id];
    const resolved = item ?? comp;
    return {
      id: slot.id,
      inspectKind: 'item',
      isAntique: false,
      name: resolved ? pickName(lang, resolved) : slot.id,
      sprite: resolved?.sprite,
      totalCost: resolved?.cost,
      note: pickText(lang, slot.note, slot.noteEn),
    };
  };

  const resolveSimpleRef = (id: string, kind: 'antique' | 'item'): { name: string; sprite?: SpriteRect; inspectKind: InspectTarget['kind'] } => {
    const antique = maps.antiques.get(id);
    if (kind === 'antique' || antique) {
      return {
        name: antique ? pickName(lang, antique) : id,
        sprite: antique?.sprite,
        inspectKind: 'antique',
      };
    }
    const item = catalogFull?.items[id] ?? catalogFull?.components[id];
    return {
      name: item ? pickName(lang, item) : id,
      sprite: item?.sprite,
      inspectKind: 'item',
    };
  };

  const formatSlotForCopy = (slot: BuildSlot): string => {
    const info = resolveSlot(slot);
    if (info.isAntique) {
      const scrollPart = info.scrollCost !== undefined
        ? info.scrollCost > 0
          ? (lang === 'en' ? `Rec ${formatGold(info.scrollCost)}` : `卷轴 ${formatGold(info.scrollCost)}`)
          : (lang === 'en' ? 'No Rec' : '免卷轴')
        : '';
      const totalPart = info.totalCost ? `${formatGold(info.totalCost)}` : '';
      const meta = [totalPart, scrollPart].filter(Boolean).join('/');
      return meta ? `${info.name}(${meta})` : info.name;
    }
    const parts: string[] = [];
    if (info.totalCost && info.totalCost > 0) parts.push(formatGold(info.totalCost));
    return parts.length > 0 ? `${info.name}(${parts.join('/')})` : info.name;
  };

  const handleCopyRoute = async () => {
    if (!activeRoute) return;
    const heroName = pickName(lang, hero);
    const routeName = pickName(lang, activeRoute);
    const diff = pickText(lang, activeRoute.difficultyTag, activeRoute.difficultyTagEn);
    const tagline = pickText(lang, activeRoute.tagline, activeRoute.taglineEn);
    const earlyLine = activeRoute.stages.early.map(formatSlotForCopy).join(' → ') || '—';
    const antiqueLine = activeRoute.stages.antiques.map(formatSlotForCopy).join(' · ') || '—';
    const lateLine = activeRoute.stages.late.map(formatSlotForCopy).join(' · ') || '—';
    const augLine = activeRoute.augmentPriority
      .slice(0, 3)
      .map(aug => {
        const s = maps.souvenirs.get(aug.souvenirId);
        const name = pickText(lang, aug.name, aug.nameEn) || (s ? pickName(lang, s) : aug.souvenirId);
        return name;
      })
      .join(' / ');
    const comboLine = activeRoute.bestCombos
      .slice(0, 3)
      .map(c => {
        const a = maps.souvenirs.get(c.pair[0]);
        const b = maps.souvenirs.get(c.pair[1]);
        return `${a ? pickName(lang, a) : c.pair[0]} + ${b ? pickName(lang, b) : c.pair[1]}`;
      })
      .join(' | ');

    const lines = lang === 'en'
      ? [
          `【Dota 2 Midway Vault】${heroName} · ${routeName}${diff ? ` [${diff}]` : ''}`,
          'Suggested build · adapt to your run',
          tagline ? `Core: ${tagline}` : '',
          `① Early: ${earlyLine}`,
          `② Core Antiques: ${antiqueLine}`,
          `③ Late options: ${lateLine}`,
          augLine ? `Augments: ${augLine}` : '',
          comboLine ? `Top Pairs: ${comboLine}` : '',
        ]
      : [
          `【迷乱奇境·奇珍藏馆】${heroName}｜${routeName}${diff ? `（${diff}）` : ''}`,
          '编辑推荐，按本局掉落调整',
          tagline ? `思路：${tagline}` : '',
          `① 前期过渡：${earlyLine}`,
          `② 核心古董：${antiqueLine}`,
          `③ 后期选择：${lateLine}`,
          augLine ? `强化优先：${augLine}` : '',
          comboLine ? `黄金搭档：${comboLine}` : '',
        ];

    if (hasNativeRoutes) lines.push(guideUrl(activeRoute.id));
    const payload = lines.filter(Boolean).join('\n');
    const ok = await copyTextSafe(payload);
    setManualCopy(ok ? '' : payload);
    if (ok) {
      setCopiedRouteId(activeRoute.id);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedRouteId(null);
        copyTimerRef.current = null;
      }, 2000);
    }
  };

  if (routes.length === 0) {
    return (
      <section class="mv-routes mv-routes--empty" aria-label={t(lang, 'routes.title')}>
        <header class="mv-routes-head">
          <div>
            <h2 class="mv-routes-title">{compact ? (lang === 'en' ? 'Builds' : '流派出装') : t(lang, 'routes.title')}</h2>
            <p class="mv-routes-sub">{t(lang, catalogFull ? 'routes.emptyNone' : 'routes.emptyFallback')}</p>
          </div>
        </header>
      </section>
    );
  }

  const routeTags = activeRoute ? pickList(lang, activeRoute.playstyleTags, activeRoute.playstyleTagsEn) : [];
  const stageDefs: Array<{
    key: 'early' | 'antiques' | 'late';
    num: string;
    label: string;
    sub: string;
    slots: BuildSlot[];
    highlight?: boolean;
  }> = activeRoute
    ? [
        {
          key: 'early',
          num: '01',
          label: t(lang, 'routes.stageEarly'),
          sub: t(lang, 'routes.stageEarlySub'),
          slots: activeRoute.stages.early,
        },
        {
          key: 'antiques',
          num: '02',
          label: t(lang, 'routes.stageAntiques'),
          sub: t(lang, 'routes.stageAntiquesSub'),
          slots: activeRoute.stages.antiques,
          highlight: true,
        },
        {
          key: 'late',
          num: '03',
          label: t(lang, 'routes.stageLate'),
          sub: t(lang, 'routes.stageLateSub'),
          slots: activeRoute.stages.late,
        },
      ]
    : [];

  return (
    <section class="mv-routes" aria-label={t(lang, 'routes.title')}>
      <header class="mv-routes-head">
        <div class="mv-routes-head-text">
          <h2 class="mv-routes-title">{compact ? (lang === 'en' ? 'Builds' : '流派出装') : t(lang, 'routes.title')}</h2>
          <p class="mv-routes-sub">
            {hasNativeRoutes ? t(lang, 'routes.subtitle') : t(lang, 'routes.emptyFallback')}
          </p>
        </div>
        {activeRoute && (
          <div class="mv-routes-head-actions">
            <button
              type="button"
              class={isCopied ? 'mv-copy-route-btn is-copied' : 'mv-copy-route-btn'}
              onClick={() => {
                void handleCopyRoute();
              }}
            >
              {isCopied
                ? (lang === 'en' ? 'Copied ✓' : '已复制 ✓')
                : (lang === 'en' ? 'Copy build' : '复制攻略')}
            </button>
            <button
              type="button"
              class={isTracked ? 'mv-route-track-btn is-tracked' : 'mv-route-track-btn'}
              aria-pressed={isTracked}
              onClick={() => onTrackRoute(isTracked ? null : activeRoute.id)}
            >
              <span class="mv-route-track-dot" aria-hidden="true" />
              <span>{isTracked ? (lang === 'en' ? 'Tracking' : '已追踪') : (lang === 'en' ? 'Track build' : '追踪流派')}</span>
            </button>
            <button
              type="button"
              class="mv-route-overlay-btn"
              onClick={onOpenOverlay}
            >
              {t(lang, 'routes.openOverlay')}
            </button>
          </div>
        )}
      </header>

      {manualCopy && (
        <label class="mv-backup-tip">
          {lang === 'en' ? 'Copy the guide manually' : '浏览器未允许复制，请长按下方攻略全选复制'}
          <textarea class="mv-backup-textarea" value={manualCopy} readOnly onFocus={e => e.currentTarget.select()} />
        </label>
      )}
      {/* 互动纪念品芯片条：「这局刷到了什么纪念品？」 */}
      {chipSouvenirs.length > 0 && (
        <div class="mv-matcher-wrap">
          {compact && <button class="mv-match-open" type="button" aria-expanded={matcherOpen} onClick={() => setMatcherOpen(prev => !prev)}>
            <span>{lang === 'en' ? 'Match souvenirs' : '按本局纪念品匹配流派'}</span>
            <span>{selectedSouvenirs.length}/2　{matcherOpen ? '−' : '＋'}</span>
          </button>}
          <div class="mv-souv-matcher" hidden={compact && !matcherOpen}>
          <div class="mv-souv-matcher-head">
            <span class="mv-souv-matcher-label">{t(lang, 'routes.chipPrompt')}</span>
            <span class="mv-souv-matcher-hint">{t(lang, 'routes.chipHint')}</span>
            {selectedSouvenirs.length > 0 && (
              <button
                type="button"
                class="mv-souv-matcher-clear"
                onClick={() => setSelectedSouvenirs([])}
              >
                {t(lang, 'routes.chipClear')}
              </button>
            )}
          </div>
          <div class="mv-souv-chips" role="group" aria-label={t(lang, 'routes.chipPrompt')}>
            {chipSouvenirs.map(souv => {
              const selected = selectedSouvenirs.includes(souv.id);
              const collected = ownedSouvenirs.has(souv.id);
              const label = pickName(lang, souv);
              return (
                <button
                  key={souv.id}
                  type="button"
                  class={[
                    'mv-souv-chip',
                    selected ? 'is-selected' : '',
                    collected ? 'is-collected' : '',
                  ].filter(Boolean).join(' ')}
                  aria-pressed={selected}
                  title={label}
                  onClick={() => handleToggleSouvenirChip(souv.id)}
                >
                  <span class="mv-souv-chip-art">
                    <FluidSprite rect={souv.sprite} sheets={catalog.sheets} />
                  </span>
                  <span class="mv-souv-chip-name">{label}</span>
                  {souv.tier && (
                    <span class={`mv-souv-chip-tier mv-tier--${souv.tier}`}>
                      {souv.tier === 'trap' ? t(lang, 'card.trap') : souv.tier}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeHints.length > 0 && (
            <div class="mv-souv-hints">
              {activeHints.map(hint => {
                const souv = maps.souvenirs.get(hint.souvenirId);
                const matchedRoute = routes.find(r => r.id === hint.recommendedRouteId);
                return (
                  <div key={hint.souvenirId} class="mv-souv-hint-card">
                    <div class="mv-souv-hint-top">
                      <span class="mv-souv-hint-badge">{t(lang, 'routes.hintBadge')}</span>
                      {souv && (
                        <button
                          type="button"
                          class="mv-souv-hint-souv"
                          onClick={() => onInspect({ kind: 'souvenir', id: souv.id })}
                        >
                          <span class="mv-souv-hint-art">
                            <FluidSprite rect={souv.sprite} sheets={catalog.sheets} />
                          </span>
                          <strong>{pickName(lang, souv)}</strong>
                        </button>
                      )}
                      {matchedRoute && (
                        <span class="mv-souv-hint-route">
                          {t(lang, 'routes.hintSwitchBtn', { name: pickName(lang, matchedRoute) })}
                        </span>
                      )}
                    </div>
                    <p class="mv-souv-hint-summary">
                      <RichText
                        text={pickText(lang, hint.summary, hint.summaryEn)}
                        lang={lang}
                        entities={entities}
                        onInspect={onInspect}
                      />
                    </p>
                    {(hint.priorityAntiques.length > 0 || hint.priorityItems.length > 0) && (
                      <div class="mv-souv-hint-links">
                        {hint.priorityAntiques.length > 0 && (
                          <div class="mv-souv-hint-group">
                            <span class="mv-souv-hint-group-label">{t(lang, 'routes.hintPriorityAntiques')}</span>
                            {hint.priorityAntiques.map(id => {
                              const ref = resolveSimpleRef(id, 'antique');
                              return (
                                <button
                                  key={`ha:${id}`}
                                  type="button"
                                  class="mv-hint-pill is-antique"
                                  onClick={() => onInspect({ kind: ref.inspectKind, id })}
                                >
                                  {ref.sprite && (
                                    <span class="mv-hint-pill-art">
                                      <FluidSprite rect={ref.sprite} sheets={catalog.sheets} />
                                    </span>
                                  )}
                                  <span>{ref.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {hint.priorityItems.length > 0 && (
                          <div class="mv-souv-hint-group">
                            <span class="mv-souv-hint-group-label">{t(lang, 'routes.hintPriorityItems')}</span>
                            {hint.priorityItems.map(id => {
                              const ref = resolveSimpleRef(id, 'item');
                              return (
                                <button
                                  key={`hi:${id}`}
                                  type="button"
                                  class="mv-hint-pill"
                                  onClick={() => onInspect({ kind: ref.inspectKind, id })}
                                >
                                  {ref.sprite && (
                                    <span class="mv-hint-pill-art">
                                      <FluidSprite rect={ref.sprite} sheets={catalog.sheets} />
                                    </span>
                                  )}
                                  <span>{ref.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </div>
      )}

      {/* 流派切换 Tabs */}
      <div class="mv-route-tabs" role="tablist" aria-label={t(lang, 'routes.title')}>
        {routes.map(route => {
          const active = activeRoute?.id === route.id;
          const isRouteTracked = trackedRouteId === route.id;
          const diffText = pickText(lang, route.difficultyTag, route.difficultyTagEn);
          return (
            <button
              key={route.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={pickName(lang, route)}
              class={['mv-route-tab', active ? 'is-active' : '', isRouteTracked ? 'is-tracked' : ''].filter(Boolean).join(' ')}
              onClick={() => setActiveRouteId(route.id)}
            >
              <div class="mv-route-tab-top">
                <strong class="mv-route-tab-name">{pickName(lang, route)}</strong>
                {diffText && <span class="mv-route-diff">{diffText}</span>}
              </div>
              <div class="mv-route-tab-meta">
                <span>{compact ? diffText : pickList(lang, route.playstyleTags, route.playstyleTagsEn).slice(0, 2).join(' · ')}</span>
                {isRouteTracked && <span class="mv-route-tab-pin">{t(lang, 'overlay.trackedTag')}</span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* 当前流派详情与三阶段出装时间轴 */}
      {activeRoute && (
        <div class="mv-route-body" role="tabpanel">
          {compact && (
            <section class="mv-pocket" aria-label={lang === 'en' ? 'Build at a glance' : '本局速查'}>
              <div class="mv-pocket-head">
                <strong>{pickName(lang, activeRoute)}</strong>
                <button class="mv-pocket-play" type="button" onClick={onOpenOverlay}>
                  {lang === 'en' ? 'Use in game' : '本局用这套'} <span aria-hidden="true">↗</span>
                </button>
              </div>
              <div class="mv-pocket-note">{lang === 'en' ? 'Tap to see recipe · Total / recipe scroll' : '点装备看合成 · 总价 / 本级卷轴'}</div>
              {stageDefs.slice(0, showLate ? 3 : 2).map(stage => (
                <div style={{ gridTemplateColumns: `32px repeat(${Math.max(1, Math.min(3, stage.slots.length))}, minmax(0,1fr))` }}
                  class={`mv-pocket-stage ${stage.highlight ? 'is-core' : ''} ${stage.key === 'late' ? 'is-late' : ''}`} key={stage.key}>
                  <span style={{ gridRow: `span ${Math.max(1, Math.ceil(stage.slots.length / 3))}` }}>{stage.key === 'late'
                    ? (lang === 'en' ? 'Late' : '后期') : stage.highlight ? (lang === 'en' ? 'Core' : '核心') : (lang === 'en' ? 'Early' : '前期')}</span>
                  {stage.slots.map(slot => {
                    const info = resolveSlot(slot);
                    const target = { kind: info.inspectKind, id: info.id };
                    const recipes = info.isAntique ? catalogFull?.antiqueDetails[slot.id]?.recipes : catalogFull?.items[slot.id]?.recipes;
                    const showRecipe = !!(recipes?.length || catalogFull?.components[slot.id]?.recipe?.length);
                    const fee = info.scrollCost ?? recipes?.[0]?.scrollCost;
                    return <button type="button" key={slot.id} onClick={() => showRecipe && onOpenRecipe ? onOpenRecipe(target) : onInspect(target)}
                      title={info.name} class={linkedSlotIds.has(slot.id) ? 'is-linked' : ''}>
                      <span class="mv-pocket-art"><FluidSprite rect={info.sprite} sheets={catalog.sheets} /></span>
                      <span>{info.name}</span>
                      <small>{info.totalCost ? formatGold(info.totalCost) : '—'}
                        {fee !== undefined && fee > 0 ? <em>{(lang === 'en' ? ' / ' : ' / 卷') + formatGold(fee)}</em> : null}</small>
                    </button>;
                  })}
                </div>
              ))}
              {activeRoute.stages.late.length > 0 && <button type="button" class="mv-pocket-more" aria-expanded={showLate}
                onClick={() => setShowLate(open => !open)}>
                {showLate ? (lang === 'en' ? 'Hide late items' : '收起后期装备')
                  : (lang === 'en' ? 'Late items' : '展开后期装备') + ' · ' + activeRoute.stages.late.length}
                <span aria-hidden="true">{showLate ? ' −' : ' ＋'}</span>
              </button>}
            </section>
          )}
          <div class="mv-route-brief">
            <p class="mv-route-tagline">
              <RichText
                text={pickText(lang, activeRoute.tagline, activeRoute.taglineEn)}
                lang={lang}
                entities={entities}
                onInspect={onInspect}
              />
            </p>
            {routeTags.length > 0 && (
              <div class="mv-route-tags">
                {routeTags.map(tag => (
                  <span key={tag} class={`mv-style-pill mv-style-pill--${classifyStyleTag(tag)}`}>{tag}</span>
                ))}
              </div>
            )}
          </div>

          {heroDetail?.eventUpgrades?.length ? (
            <details class="mv-event-guide" key={hero.id}>
              <summary>
                <strong>{lang === 'en' ? 'Event upgrades' : '本模式技能变化'}</strong>
                <span>{heroDetail.eventUpgrades.map(note => note.kind === 'scepter'
                  ? (lang === 'en' ? 'Scepter' : '神杖') : (lang === 'en' ? 'Shard' : '魔晶')).join(' · ')}</span>
              </summary>
              {heroDetail.eventUpgrades.map(note => (
                <div key={note.kind}>
                  <strong>{note.kind === 'scepter' ? (lang === 'en' ? 'Scepter' : '神杖') : (lang === 'en' ? 'Shard' : '魔晶')}
                    <small>{note.affix ? (lang === 'en' ? 'Affix pool' : '可选词缀') : (lang === 'en' ? 'Skill' : '技能改动')}</small>
                  </strong>
                  <p>{lang === 'en' ? note.textEn : note.text}</p>
                </div>
              ))}
              {heroDetail.eventUpgrades.some(n => n.affix) &&
                <p>{lang === 'en' ? 'Affixes are possible rolls. Check your current run.' : '词缀需要本局抽到，购买装备不会自动获得全部词缀。'}</p>}
            </details>
          ) : null}
          <div class="mv-timeline">
            {stageDefs.map((stage, stageIdx) => (
              <div key={stage.key} class="mv-timeline-segment">
                <section class={stage.highlight ? 'mv-stage mv-stage--antiques' : 'mv-stage'}>
                  <header class="mv-stage-head">
                    <span class="mv-stage-num">{stage.num}</span>
                    <div class="mv-stage-titles">
                      <h3>{stage.label}</h3>
                      <span>{stage.sub}</span>
                    </div>
                  </header>

                  <div class="mv-stage-slots">
                    {stage.slots.length === 0 ? (
                      <p class="mv-stage-empty">—</p>
                    ) : stage.slots.map((slot, idx) => {
                      const info = resolveSlot(slot);
                      const isAntique = info.isAntique;
                      const isSynergyLinked = linkedSlotIds.has(slot.id);
                      return (
                        <div
                          key={`${stage.key}:${slot.id}:${idx}`}
                          class={[
                            'mv-rslot',
                            isAntique ? 'is-antique' : 'is-item',
                            isAntique && info.collected ? 'is-collected' : '',
                            isSynergyLinked ? 'is-synergy-linked' : '',
                          ].filter(Boolean).join(' ')}
                        >
                          <button
                            type="button"
                            class="mv-rslot-main"
                            title={`${info.name} · ${t(lang, 'routes.clickToInspect')}`}
                            onClick={() => onInspect({ kind: info.inspectKind, id: info.id })}
                          >
                            <span class="mv-rslot-art">
                              <FluidSprite rect={info.sprite} sheets={catalog.sheets} />
                            </span>
                            <span class="mv-rslot-info">
                              <span class="mv-rslot-name">{info.name}</span>
                              <span class="mv-rslot-meta">
                                {isAntique && info.scrollCost !== undefined && (
                                  <span class={info.scrollCost > 0 ? 'mv-rslot-scroll' : 'mv-rslot-scroll is-free'}>
                                    {info.scrollCost > 0
                                      ? t(lang, 'routes.scrollShort', { cost: formatGold(info.scrollCost) })
                                      : t(lang, 'routes.noScrollShort')}
                                  </span>
                                )}
                                {!isAntique && info.totalCost !== undefined && info.totalCost > 0 && (
                                  <span class="mv-rslot-cost">{formatGold(info.totalCost)}</span>
                                )}
                              </span>
                              {info.note && (
                                <span class="mv-rslot-note">
                                  <RichText text={info.note} lang={lang} entities={entities} onInspect={onInspect} />
                                </span>
                              )}
                            </span>
                          </button>

                          {isAntique && (
                            <button
                              type="button"
                              class={info.collected ? 'mv-rslot-check is-checked' : 'mv-rslot-check'}
                              aria-pressed={Boolean(info.collected)}
                              aria-label={info.collected ? `${info.name} ${t(lang, 'header.collected')}` : `${t(lang, 'card.stampTitle')} ${info.name}`}
                              title={info.collected ? t(lang, 'card.unStampTitle') : t(lang, 'card.stampTitle')}
                              onClick={event => {
                                event.stopPropagation();
                                onStamp('antique', info.id);
                              }}
                            >
                              {info.collected ? '✓' : '＋'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {stageIdx < stageDefs.length - 1 && (
                  <div class="mv-timeline-arrow" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18">
                      <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 核心强化优先级 + 双纪念品搭档 */}
          {(activeRoute.augmentPriority.length > 0 || activeRoute.bestCombos.length > 0) && (
            <div class="mv-route-extras">
              {activeRoute.augmentPriority.length > 0 && (
                <section class="mv-route-extra">
                  <h3 class="mv-route-extra-title">{t(lang, 'routes.augmentTitle')}</h3>
                  <ul class="mv-aug-list">
                    {activeRoute.augmentPriority.map((aug, idx) => {
                      const souv = maps.souvenirs.get(aug.souvenirId);
                      const augName = pickText(lang, aug.name, aug.nameEn);
                      const augDesc = pickText(lang, aug.desc, aug.descEn);
                      return (
                        <li key={`${aug.souvenirId}:${idx}`}>
                          <button
                            type="button"
                            class="mv-aug-btn"
                            title={t(lang, 'routes.clickToInspect')}
                            onClick={() => onInspect({ kind: 'souvenir', id: aug.souvenirId })}
                          >
                            <span class="mv-aug-art">
                              <FluidSprite rect={souv?.sprite} sheets={catalog.sheets} />
                            </span>
                            <span class="mv-aug-text">
                              <strong>{augName || (souv ? pickName(lang, souv) : aug.souvenirId)}</strong>
                              {augDesc && (
                                <small>
                                  <RichText text={augDesc} lang={lang} entities={entities} onInspect={onInspect} />
                                </small>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {activeRoute.bestCombos.length > 0 && (
                <section class="mv-route-extra">
                  <h3 class="mv-route-extra-title">{t(lang, 'routes.combosTitle')}</h3>
                  <ul class="mv-combo-list">
                    {activeRoute.bestCombos.map((combo, idx) => {
                      const first = maps.souvenirs.get(combo.pair[0]);
                      const second = maps.souvenirs.get(combo.pair[1]);
                      const note = pickText(lang, combo.note, combo.noteEn);
                      return (
                        <li key={`${combo.pair[0]}:${combo.pair[1]}:${idx}`} class="mv-combo-row">
                          <div class="mv-synergy-pair">
                            <button
                              type="button"
                              class="mv-synergy-chip"
                              title={t(lang, 'routes.clickToInspect')}
                              onClick={() => onInspect({ kind: 'souvenir', id: combo.pair[0] })}
                            >
                              <span class="mv-combo-art">
                                <FluidSprite rect={first?.sprite} sheets={catalog.sheets} />
                              </span>
                              <span>{first ? pickName(lang, first) : combo.pair[0]}</span>
                            </button>
                            <span
                              class="mv-synergy-link-icon"
                              aria-label={lang === 'en' ? 'Synergy' : '羁绊'}
                              title={lang === 'en' ? 'Synergy Pair' : '羁绊搭档'}
                            >
                              ⟷
                            </span>
                            <button
                              type="button"
                              class="mv-synergy-chip"
                              title={t(lang, 'routes.clickToInspect')}
                              onClick={() => onInspect({ kind: 'souvenir', id: combo.pair[1] })}
                            >
                              <span class="mv-combo-art">
                                <FluidSprite rect={second?.sprite} sheets={catalog.sheets} />
                              </span>
                              <span>{second ? pickName(lang, second) : combo.pair[1]}</span>
                            </button>
                          </div>
                          <div class="mv-combo-meta">
                            {note && (
                              <span class="mv-combo-note">
                                <RichText text={note} lang={lang} entities={entities} onInspect={onInspect} />
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
