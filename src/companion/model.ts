import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  BuildSlot,
  CatalogFull,
  CatalogLite,
  HeroLite,
  InspectTarget,
  SaveState,
  SearchIndex,
} from '../types/schema';
import { chooseBuild } from '../core/guide';

export const tabs = ['rank', 'build', 'vault', 'now', 'collection'] as const;
type Tab = (typeof tabs)[number];
export type Band = 'all' | 'low' | 'mid' | 'high';
export type Stage = 'early' | 'antiques' | 'late';
export type Window = 'sample' | 'recent' | 'ever' | 'patch';
type Sheet =
  | 'heroes'
  | 'routes'
  | 'tools'
  | 'source'
  | 'share'
  | 'guide'
  | 'new'
  | 'pick'
  | 'note'
  | 'partners'
  | 'glossary'
  | 'compare'
  | 'about'
  | 'ranks'
  | 'clear'
  | null;
export type Mode = 'guide' | 'observed' | 'journal';
type View = {
  tab: Tab;
  band: Band;
  rBand: Band;
  stage: Stage;
  mode: Mode;
  period: Window;
  sort: 'rate' | 'pick' | 'games';
  rankQuery: string;
  vaultQuery: string;
  vaultScope: 'all' | 'core' | 'pool' | 'missing' | 'pinned';
  result: 'cleared' | 'failed' | 'all';
  topic: 'order' | 'gear' | 'souvenir' | 'augment' | 'trend';
  ranking: 'hero' | 'guide';
  guideSort: 'editor' | 'popularity' | 'effect';
  pool: 'all' | 'highRank';
  general: boolean;
};
export type ItemNote = {
  id: string;
  stage: Stage;
  route: string;
  type: 'gear' | 'souvenir' | 'augment';
  index?: number;
};
type Saved = { view: View; hero: string; route?: string; y: number };
export type Tool =
  | 'search'
  | 'sync'
  | 'scan'
  | 'poster'
  | 'backup'
  | 'compare'
  | 'lang'
  | 'overlay'
  | 'data'
  | 'help'
  | 'sound'
  | 'retry';
function startTab(): Tab {
  const hash = location.hash.slice(1) as Tab;
  return tabs.includes(hash) ? hash : 'build';
}
function newView(): View {
  return {
    tab: startTab(),
    band: 'all',
    rBand: 'all',
    stage: 'early',
    mode: 'guide',
    period: 'sample',
    sort: 'rate',
    rankQuery: '',
    vaultQuery: '',
    vaultScope: 'all',
    result: 'all',
    topic: 'order',
    ranking: 'hero',
    guideSort: 'editor',
    pool: 'all',
    general: false,
  };
}
export function useCompanion(
  hero: string,
  routes: Record<string, string>,
  select: (hero: string, route?: string) => void
) {
  const route = routes[hero];
  const [view, setView] = useState(newView);
  const [sheet, open] = useState<Sheet>(null);
  const [baskets, setBaskets] = useState<Record<string, string[]>>({});
  const [journals, write] = useState<Record<string, ItemNote[]>>({});
  const key = hero + '|' + view.band;
  const basket = baskets[key] ?? [];
  const basketSet = (items: string[]) => setBaskets((prev) => ({ ...prev, [key]: items }));
  const notes = journals[key] ?? [];
  const entries = useRef(new Map<number, Saved>());
  const session = useRef(performance.timeOrigin);
  const serial = useRef(0);
  const pos = useRef(0);
  const focus = useRef({ hero, view, route, select });
  focus.current = { hero, view, route, select };
  const change = (fields: Partial<View>) => setView((v) => ({ ...v, ...fields }));
  function stash() {
    const here = focus.current;
    entries.current.set(pos.current, { hero: here.hero, route: here.route, view: here.view, y: scrollY });
  }
  useEffect(() => {
    const initial = history.scrollRestoration;
    try {
      history.scrollRestoration = 'manual';
      history.replaceState({ session: session.current, companion: 0 }, '');
    } catch {}
    function restore(evt: PopStateEvent) {
      const id = evt.state?.companion;
      const saved = evt.state?.session === session.current ? entries.current.get(id) : undefined;
      if (!saved) {
        stash();
        pos.current = ++serial.current;
        try {
          history.replaceState({ session: session.current, companion: pos.current }, '');
        } catch {}
        setView(newView());
        open(null);
        scrollTo(0, 0);
        const build = new URL(location.href).searchParams.get('build');
        if (
          build &&
          /^[a-z0-9_]+__[a-z0-9_-]+$/.test(build) &&
          !location.hash.includes('c=') &&
          !new URL(location.href).searchParams.has('c')
        )
          focus.current.select(build.split('__')[0], build);
        return;
      }
      stash();
      pos.current = id;
      setView(saved.view);
      open(null);
      if (saved.hero) focus.current.select(saved.hero, saved.route);
      requestAnimationFrame(() => requestAnimationFrame(() => scrollTo({ top: saved.y, behavior: 'instant' })));
    }
    function anchor() {
      const hash = location.hash.slice(1) as Tab;
      if (history.state?.companion == null && tabs.includes(hash)) {
        stash();
        pos.current = ++serial.current;
        try {
          history.replaceState({ companion: pos.current, session: session.current }, '');
        } catch {}
        setView((v) => ({ ...v, tab: hash }));
        open(null);
        scrollTo(0, 0);
      }
    }
    window.addEventListener('popstate', restore);
    window.addEventListener('hashchange', anchor);
    return () => {
      window.removeEventListener('popstate', restore);
      window.removeEventListener('hashchange', anchor);
      history.scrollRestoration = initial;
    };
  }, []);
  function go(next: Partial<View>, h?: string, r?: string) {
    stash();
    const dest = { ...view, ...next };
    const url = new URL(location.href);
    if (!new URLSearchParams(url.hash.slice(1)).has('c') && !url.searchParams.has('c')) {
      url.hash = dest.tab;
      if ((h && h !== hero) || r || dest.tab !== 'build') url.searchParams.delete('build');
      if (dest.tab === 'build' && r) url.searchParams.set('build', r);
      url.searchParams.delete('mode');
    }
    pos.current = ++serial.current;
    const state = { companion: pos.current, session: session.current };
    try {
      history.pushState(state, '', url.href);
    } catch {
      try {
        history.pushState(state, '', url.hash || location.hash || undefined);
      } catch {}
    }
    if (h && (h !== hero || r)) select(h, r ?? routes[h]);
    setView(dest);
    open(null);
    scrollTo({ top: 0, behavior: 'instant' });
  }
  const record = (note: ItemNote) => write((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), note] }));
  const undo = () => write((prev) => ({ ...prev, [key]: (prev[key] ?? []).slice(0, -1) }));
  const reset = () => {
    write((prev) => ({ ...prev, [key]: [] }));
    basketSet([]);
    open(null);
  };
  function toggle(id: string) {
    setBaskets((prev) => {
      const items = prev[key] ?? [];
      return {
        ...prev,
        [key]: items.includes(id) ? items.filter((v) => v !== id) : items.length < 3 ? [...items, id] : items,
      };
    });
  }
  return { view, sheet, open, change, go, basket, basketSet, toggle, record, notes, undo, reset };
}
export interface FrontProps {
  m: ReturnType<typeof useCompanion>;
  hero: HeroLite;
  cat: CatalogLite;
  full: CatalogFull | null;
  state: SaveState;
  idx: SearchIndex;
  en: boolean;
  sound: boolean;
  recent: string[];
  active?: string;
  tracked: string | null;
  tools: Record<Tool, () => void>;
  closeInspection: () => void;
  onStamp: (kind: 'antique' | 'souvenir', id: string) => void;
  onPin: (id: string) => void;
  onTrack: (route: string | null) => void;
  inspect: (target: InspectTarget, note?: BuildSlot) => void;
}
export type VM = ReturnType<typeof createVM>;
export function createVM(p: FrontProps) {
  const { m, en, cat, full, hero } = p;
  const l = (zh: string, eg?: string) => (en && eg ? eg : zh);
  const name = (o?: { name: string; nameEn?: string } | null) =>
    o ? l(o.name, o.nameEn) : l('未识别', 'Unidentified');
  const detail = full?.heroDetails[hero.id];
  const routes = detail?.buildRoutes ?? [];
  const route = chooseBuild(routes, p.active, p.tracked);
  const souvenirs = new Map(cat.souvenirs.map((o) => [o.id, o]));
  const antiques = new Map(cat.antiques.map((o) => [o.id, o]));
  const heroes = new Map(cat.heroes.map((o) => [o.id, o]));
  const gear = (id: string) => antiques.get(id) ?? full?.items[id] ?? full?.components[id];
  const see = (id: string, note?: BuildSlot) => {
    m.open(null);
    p.inspect({ kind: antiques.has(id) ? 'antique' : souvenirs.has(id) ? 'souvenir' : 'item', id }, note);
  };
  const tool = (t: Tool) => {
    m.open(null);
    p.tools[t]();
  };
  const bandName = (b: Band) => ({ all: l('全部难度', 'All tiers'), low: 'N1–3', mid: 'N4', high: 'N5+' })[b];
  const stageName = (s: Stage) =>
    ({ early: l('前期装备', 'Early'), antiques: l('古董优先', 'Antiques'), late: l('后期备选', 'Late') })[s];
  const direct = (b: Band, r = route) => b === 'high' && r?.difficultyTag.includes('难5+');
  const hint = (b: Band, r = route) =>
    direct(b, r)
      ? l('N5+ 编辑主推', 'N5+ editor pick')
      : b === 'all'
        ? l('编辑路线', 'Editor guide')
        : bandName(b) + l(' · 通用攻略', ' · General guide');
  function match(q: string, k: 'hero' | 'souvenir') {
    if (!q.trim()) return null;
    const keys = new Set(
      p.idx
        .search(q, 400)
        .filter((h) => h.kind === k)
        .map((h) => h.id)
    );
    if (k === 'souvenir' && full) {
      const s = q.trim().toLowerCase();
      for (const [id, d] of Object.entries(full.souvenirDetails))
        if (
          [d.summary, d.summaryEn, ...d.descBlocks, ...(d.descBlocksEn ?? [])].some((t) =>
            t?.toLowerCase().includes(s)
          )
        )
          keys.add(id);
    }
    return keys;
  }
  return {
    ...p,
    detail,
    routes,
    route,
    souvenirs,
    antiques,
    heroes,
    gear,
    see,
    tool,
    bandName,
    stageName,
    direct,
    hint,
    name,
    l,
    match,
  };
}
