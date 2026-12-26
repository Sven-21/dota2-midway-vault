import { version as appVersion } from '../package.json';
import { useCompanion } from './companion/model';
import { Companion } from './companion/Companion';
import { PrivacyDetails } from './ui/PrivacyDetails';
import { defaultAvailable } from './core/heroUnlock';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { decodeShareCode, encodeShareCode } from './core/bitset';
import {
  loadAliases,
  loadCatalogFull,
  loadCatalogLite,
  loadItemIdMap,
  loadRecognizerTemplates,
} from './core/catalog';
import { computeDataAgeDays, loadSourceManifest, type SourceManifestData } from './core/freshness';
import { loadInitialLang, persistLang, pickList, pickName, pickText, t } from './core/i18n';
import { recommendNextHeroes } from './core/recommender';
import { buildEntityLookup, RichText } from './core/richText';
import { requestedGuide } from './core/guide';
import { createSaveStore } from './core/saveStore';
import { createSearchIndex } from './core/search';
import { countSynergiesForId } from './core/synergy';
import type {
  AntiqueLite,
  BatchSavePatch,
  CatalogFull,
  CatalogLite,
  HeroLite,
  ImportPreview,
  InspectTarget,
  ItemIdMap,
  Lang,
  RecognizerTemplatePack,
  SaveState,
  SaveStore,
  SearchHit,
  SearchIndex,
  SouvenirLite,
  SpriteRect,
  StorageMode,
} from './types/schema';
import { AppraisalDesk } from './ui/AppraisalDesk';
import { BuildRoutePanel } from './ui/BuildRoutePanel';
import { CabinetHeader } from './ui/CabinetHeader';
import { CardTile, FluidSprite, formatGold } from './ui/CardTile';
import { HeroNav } from './ui/HeroNav';
import { OverlayTable } from './ui/OverlayTable';
import { SearchModal } from './ui/SearchModal';
import { ShortcutHelp } from './ui/ShortcutHelp';
import { useHotkeys } from './ui/useHotkeys';

import { deferredDialog } from './ui/deferredDialog';

const OpenDotaModal = deferredDialog<import('./ui/OpenDotaModal').OpenDotaModalProps>(
  () => import('./ui/OpenDotaModal').then(module => module.OpenDotaModal),
);
const ScreenshotModal = deferredDialog<import('./ui/ScreenshotModal').ScreenshotModalProps>(
  () => import('./ui/ScreenshotModal').then(module => module.ScreenshotModal),
);
const PosterCompareModal = deferredDialog<import('./ui/PosterCompareModal').PosterCompareModalProps>(
  () => import('./ui/PosterCompareModal').then(module => module.PosterCompareModal),
);
const DataFreshnessModal = deferredDialog<import('./ui/DataFreshnessModal').DataFreshnessModalProps>(
  () => import('./ui/DataFreshnessModal').then(module => module.DataFreshnessModal),
);

const localCredits = typeof document === 'undefined' ? null : document.getElementById('midway-credits')?.textContent;
const creditsURL = localCredits ? 'data:text/plain;charset=utf-8,' + encodeURIComponent(localCredits) : './credits.txt';
const TRACKED_ROUTES_KEY = 'midway_tracked_routes';
const RECENT_HEROES_KEY = 'midway_recent_heroes';
const QUICK_FILTER_EN: Record<string, string> = {
  治疗: 'Heal',
  灼烧: 'Burn',
  减速: 'Slow',
  暴击: 'Crit',
};
const SHORT_HERO_EN: Record<string, string> = {
  keeper_of_the_light: 'KotL',
  legion_commander: 'LC',
  crystal_maiden: 'CM',
  spirit_breaker: 'SB',
  troll_warlord: 'Troll',
};

function pickShortHeroName(lang: Lang, hero: HeroLite): string {
  if (lang === 'en') return SHORT_HERO_EN[hero.id] ?? pickName(lang, hero);
  return pickName(lang, hero);
}

type SectionKey = 'routes' | 'gear' | 'antiques' | 'main' | 'flex';
type CardFilterMode = 'all' | 'missing' | 'recommended';

function loadRecentHeroes(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_HEROES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentHeroes(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECENT_HEROES_KEY, JSON.stringify(ids.slice(0, 6)));
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
}

function loadTrackedRoutes(): Record<string, string | null> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TRACKED_ROUTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, string | null>;
  } catch {
    return {};
  }
}

function saveTrackedRoutes(map: Record<string, string | null>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TRACKED_ROUTES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
}

interface ToastState {
  token: string;
  message: string;
}

let sharedAudioCtx: AudioContext | null = null;

function playStampSound(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtor = window.AudioContext
      ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtor();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.085);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  } catch {
    // Audio feedback is strictly optional.
  }
}

function readInitialOverlayMode(): boolean {
  if (typeof window === 'undefined') return false;
  return !readIncomingCodeFromUrl() && new URLSearchParams(window.location.search).get('mode') === 'overlay';
}

function readIncomingCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (hash && hash.includes('c=')) {
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const code = params.get('c')?.trim();
    if (code) return code;
  }
  const searchCode = new URLSearchParams(window.location.search).get('c')?.trim();
  return searchCode || null;
}

function countTotalCollected(state: SaveState): number {
  return state.ownedHeroes.length
    + state.n5Heroes.length
    + state.clearedHeroes.length
    + state.antiques.length
    + state.souvenirs.length;
}

export function App(): JSX.Element {
  const [catalog, setCatalog] = useState<CatalogLite | null>(null);
  const [catalogFull, setCatalogFull] = useState<CatalogFull | null>(null);
  const [searchIndex, setSearchIndex] = useState<SearchIndex | null>(null);
  const [itemIdMap, setItemIdMap] = useState<ItemIdMap | null>(null);
  const [templates, setTemplates] = useState<RecognizerTemplatePack | null>(null);
  const [state, setState] = useState<SaveState | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>('idb');
  const [sessionRoutes, setSessionRoutes] = useState<Record<string, string>>({});
  const [guideRequest, setGuideRequest] = useState<ReturnType<typeof requestedGuide>>(null);
  const [recovery, setRecovery] = useState<'merged' | 'damaged' | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [detailsFailed, setDetailsFailed] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const storeRef = useRef<SaveStore | null>(null);
  const fullRequestedRef = useRef(false);
  const itemMapRequestedRef = useRef(false);
  const templatesRequestedRef = useRef(false);
  const stampTimersRef = useRef<Map<string, number>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const sweepTimerRef = useRef<number | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressBtnClickUntilRef = useRef(0);
  const swipeFeedbackTimerRef = useRef<number | null>(null);

  const [lang, setLang] = useState<Lang>(() => loadInitialLang());
  const isEn = lang === 'en';
  const [trackedRouteMap, setTrackedRouteMap] = useState<Record<string, string | null>>(() => loadTrackedRoutes());
  const [recentHeroIds, setRecentHeroIds] = useState<string[]>(() => loadRecentHeroes());
  const [heroExpanded, setHeroExpanded] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionKey>('routes');
  const [routeJumpNonce, setRouteJumpNonce] = useState(0);

  const [selectedHeroId, setSelectedHeroId] = useState('');
  const [overlayMode, setOverlayMode] = useState<boolean>(readInitialOverlayMode);
  const [headerExpanded, setHeaderExpanded] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [cardFilter, setCardFilter] = useState<CardFilterMode>('all');
  const [quickEffectFilter, setQuickEffectFilter] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [switchFeedback, setSwitchFeedback] = useState<{ heroName: string; dir: -1 | 1 } | null>(null);
  const [isMobile, setIsMobile] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 719px)').matches
      : false
  ));

  const [deskTarget, setDeskTarget] = useState<InspectTarget | null>(null);
  const [deskFlipped, setDeskFlipped] = useState(false);
  const [justStampedIds, setJustStampedIds] = useState<Record<string, boolean>>({});
  const [batchSweepIds, setBatchSweepIds] = useState<string[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterTab, setPosterTab] = useState<'poster' | 'compare' | 'backup'>('poster');
  const [freshnessOpen, setFreshnessOpen] = useState(false);
  const [sourceManifest, setSourceManifest] = useState<SourceManifestData | null>(null);

  const [rawIncomingCode, setRawIncomingCode] = useState<string | null>(readIncomingCodeFromUrl);
  const [friendBannerDismissed, setFriendBannerDismissed] = useState(false);

  const ensureCatalogFull = useCallback(() => {
    if (fullRequestedRef.current) return;
    fullRequestedRef.current = true;
    setDetailsFailed(false);
    loadCatalogFull()
      .then(data => setCatalogFull(data))
      .catch(() => {
        fullRequestedRef.current = false;
        setDetailsFailed(true);
      });
  }, []);

  const ensureItemIdMap = useCallback(() => {
    if (itemMapRequestedRef.current) return;
    itemMapRequestedRef.current = true;
    loadItemIdMap()
      .then(data => setItemIdMap(data))
      .catch(() => {
        itemMapRequestedRef.current = false;
      });
  }, []);

  const ensureTemplates = useCallback(() => {
    if (templatesRequestedRef.current) return;
    templatesRequestedRef.current = true;
    loadRecognizerTemplates()
      .then(data => setTemplates(data))
      .catch(() => {
        templatesRequestedRef.current = false;
      });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 719px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([loadCatalogLite(), loadAliases()])
      .then(async ([loadedCatalog, aliases]) => {
        const store = createSaveStore(loadedCatalog, {
          onStorageChange: mode => { if (active) setStorageMode(mode); },
          onRecovery: reason => { if (active) setRecovery(reason); },
          onWrite: () => channelRef.current?.postMessage('changed'),
        });
        const loaded = await store.load();
        if (!active) return;
        storeRef.current = store;
        setCatalog(loadedCatalog);
        setSearchIndex(createSearchIndex(loadedCatalog, aliases));
        setState(loaded.state);
        const last = loadRecentHeroes().find(id => loadedCatalog.heroes.some(hero => hero.id === id));
        const incoming = readIncomingCodeFromUrl();
        const previewingFriend = incoming && !('error' in decodeShareCode(incoming, loadedCatalog.bitsetOrder));
        const guide = previewingFriend ? null : requestedGuide(window.location.href, loadedCatalog.heroes);
        setGuideRequest(guide);
        if (guide) setSessionRoutes({ [guide.hero]: guide.id });
        setSelectedHeroId((guide ? guide.hero : last) ?? 'legion_commander');
        setHeaderExpanded(!window.matchMedia?.('(max-width: 719px)').matches && countTotalCollected(loaded.state) > 0);
        ensureCatalogFull();
      })
      .catch(error => {
        if (!active) return;
        const fallback = loadInitialLang() === 'en' ? 'Failed to load vault catalog' : '藏馆目录加载失败';
        setBootError(error instanceof Error ? error.message : fallback);
      });

    return () => {
      active = false;
    };
  }, [ensureCatalogFull]);

  useEffect(() => {
    let active = true;
    loadSourceManifest()
      .then(manifest => {
        if (active && manifest) setSourceManifest(manifest);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const timer of stampTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      stampTimersRef.current.clear();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (sweepTimerRef.current !== null) window.clearTimeout(sweepTimerRef.current);
      if (swipeFeedbackTimerRef.current !== null) window.clearTimeout(swipeFeedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (batchSweepIds.length === 0) return;
    const skipSweep = () => {
      if (sweepTimerRef.current !== null) {
        window.clearTimeout(sweepTimerRef.current);
        sweepTimerRef.current = null;
      }
      setBatchSweepIds([]);
    };
    window.addEventListener('pointerdown', skipSweep, { once: true });
    return () => window.removeEventListener('pointerdown', skipSweep);
  }, [batchSweepIds.length]);

  const reloadSave = useCallback(async () => {
    const store = storeRef.current;
    if (!store) return;
    const loaded = await store.load();
    setState(loaded.state);
  }, []);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void reloadSave(); };
    const changed = (event: StorageEvent) => {
      if (event.key?.startsWith('dota2-midway-vault:')) refresh();
    };
    const readLink = () => {
      const code = readIncomingCodeFromUrl();
      setRawIncomingCode(code);
      setFriendBannerDismissed(false);
      if (code) { setOverlayMode(false); setDeskTarget(null); }
    };
    try {
      const channel = new BroadcastChannel('midway-vault:local:midway');
      channelRef.current = channel;
      channel.onmessage = event => { if (event.data === 'changed') refresh(); };
    } catch { /* storage events and focus still refresh this tab */ }
    window.addEventListener('storage', changed);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('hashchange', readLink);
    return () => {
      channelRef.current?.close();
      channelRef.current = null;
      window.removeEventListener('storage', changed);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('hashchange', readLink);
    };
  }, [reloadSave]);

  useEffect(() => {
    if (location.protocol === 'file:') return;
    const url = new URL(location.href);
    if (overlayMode) url.searchParams.set('mode', 'overlay');
    else if (url.searchParams.get('mode') === 'overlay') url.searchParams.delete('mode');
    if (url.href !== location.href) {
      try { history.replaceState(history.state, '', url); } catch { /* embedded view */ }
    }
  }, [overlayMode, rawIncomingCode]);

  const incomingFriendCode = useMemo(() => {
    if (!rawIncomingCode || !catalog) return null;
    const decoded = decodeShareCode(rawIncomingCode, catalog.bitsetOrder);
    if ('error' in decoded) return null;
    return rawIncomingCode.includes('#c=')
      ? rawIncomingCode.slice(rawIncomingCode.indexOf('#c=') + 3)
      : rawIncomingCode;
  }, [rawIncomingCode, catalog]);

  const shareCode = useMemo(() => {
    if (!catalog || !state) return '';
    try {
      return encodeShareCode(state, catalog.bitsetOrder);
    } catch {
      return '';
    }
  }, [catalog, state]);

  const recommendations = useMemo(() => {
    if (!catalog || !state) return [];
    return recommendNextHeroes(state, catalog, 5);
  }, [catalog, state]);

  const lookup = useMemo(() => {
    const antiques = new Map<string, AntiqueLite>();
    const souvenirs = new Map<string, SouvenirLite>();
    if (catalog) {
      for (const a of catalog.antiques) antiques.set(a.id, a);
      for (const s of catalog.souvenirs) souvenirs.set(s.id, s);
    }
    return { antiques, souvenirs };
  }, [catalog]);

  const entityLookup = useMemo(
    () => (catalog ? buildEntityLookup(catalog, catalogFull, lang) : null),
    [catalog, catalogFull, lang],
  );

  const showToast = useCallback((token: string, message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ token, message });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 5000);
  }, []);

  const triggerStampFlash = useCallback((id: string) => {
    const existing = stampTimersRef.current.get(id);
    if (existing !== undefined) window.clearTimeout(existing);
    setJustStampedIds(prev => ({ ...prev, [id]: true }));
    const timer = window.setTimeout(() => {
      stampTimersRef.current.delete(id);
      setJustStampedIds(prev => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 310);
    stampTimersRef.current.set(id, timer);
  }, []);

  const triggerBatchSweep = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    if (sweepTimerRef.current !== null) {
      window.clearTimeout(sweepTimerRef.current);
    }
    setBatchSweepIds(ids);
    sweepTimerRef.current = window.setTimeout(() => {
      sweepTimerRef.current = null;
      setBatchSweepIds([]);
    }, 1100);
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    }
  }, [lang]);

  const handleToggleLang = useCallback(() => {
    setLang(prev => {
      const next: Lang = prev === 'zh' ? 'en' : 'zh';
      persistLang(next);
      if (typeof document !== 'undefined') {
        document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN';
      }
      return next;
    });
  }, []);

  const handleTrackRoute = useCallback((routeId: string | null) => {
    if (!selectedHeroId) return;
    setTrackedRouteMap(prev => {
      const next = { ...prev, [selectedHeroId]: routeId };
      saveTrackedRoutes(next);
      return next;
    });
  }, [selectedHeroId]);

  const handleStamp = useCallback((kind: 'antique' | 'souvenir', id: string) => {
    const store = storeRef.current;
    if (!store || !state) return;
    const wasCollected = kind === 'antique'
      ? state.antiques.includes(id)
      : state.souvenirs.includes(id);
    const entry = kind === 'antique' ? lookup.antiques.get(id) : lookup.souvenirs.get(id);
    const label = entry ? pickName(lang, entry) : id;

    store.toggle(kind, id, 'manual', !wasCollected)
      .then(({ state: nextState, undoToken }) => {
        setState(nextState);
        if (!undoToken) return;
        triggerStampFlash(id);
        if (!wasCollected && soundEnabled) playStampSound();
        showToast(
          undoToken,
          lang === 'en'
            ? (wasCollected ? `Removed: ${label}` : `Stamped: ${label}`)
            : (wasCollected ? `已取消收集：${label}` : `已盖章入藏：${label}`),
        );
      })
      .catch(() => {});
  }, [state, lookup, lang, soundEnabled, triggerStampFlash, showToast]);

  const handleToggleOwned = useCallback((heroId: string) => {
    const store = storeRef.current;
    if (!store || !state) return;
    store.toggle('ownedHero', heroId, 'manual', !state.ownedHeroes.includes(heroId))
      .then(({ state: nextState, undoToken }) => {
        setState(nextState);
        if (!undoToken) return;
        showToast(undoToken, lang === 'en' ? 'Updated owned heroes' : '已更新拥有英雄状态');
      })
      .catch(() => {});
  }, [state, lang, showToast]);

  const handleToggleN5 = useCallback((heroId: string) => {
    const store = storeRef.current;
    if (!store || !state) return;
    store.toggle('n5Hero', heroId, 'manual', !state.n5Heroes.includes(heroId))
      .then(({ state: nextState, undoToken }) => {
        setState(nextState);
        if (!undoToken) return;
        showToast(undoToken, lang === 'en' ? 'Updated N5 stamp' : '已更新 N5 印章状态');
      })
      .catch(() => {});
  }, [state, lang, showToast]);

  const handleTogglePin = useCallback((id: string) => {
    const store = storeRef.current;
    if (!store || !state) return;
    store.toggle('pin', id, 'manual', !state.pins.includes(id))
      .then(({ state: nextState, undoToken }) => {
        setState(nextState);
        if (!undoToken) return;
        const pinned = nextState.pins.includes(id);
        showToast(
          undoToken,
          lang === 'en'
            ? (pinned ? 'Pinned item' : 'Unpinned item')
            : (pinned ? '已置顶藏品' : '已取消置顶'),
        );
      })
      .catch(() => {});
  }, [state, lang, showToast]);

  const handleUndoToken = useCallback((token: string) => {
    const store = storeRef.current;
    if (!store) return;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
    store.undo(token)
      .then(nextState => setState(nextState))
      .catch(() => {});
  }, []);

  const handleCommitSync = useCallback(async (patch: BatchSavePatch, label: string) => {
    const store = storeRef.current;
    if (!store || !state) return { batchId: '', addedCount: 0 };
    const existingAntiques = new Set(state.antiques);
    const addedAntiqueIds = (patch.antiques ?? []).filter(id => !existingAntiques.has(id));

    const openDotaPatch: BatchSavePatch = {};
    if (patch.clearedHeroes?.length) openDotaPatch.clearedHeroes = patch.clearedHeroes;
    if (patch.antiques?.length) openDotaPatch.antiques = patch.antiques;

    const result = await store.applyBatch(openDotaPatch, { additiveOnly: true, source: 'openDota', label });
    setState(result.state);
    if (result.addedCount > 0) {
      if (addedAntiqueIds.length > 0) triggerBatchSweep(addedAntiqueIds);
      if (soundEnabled) playStampSound();
      showToast(result.batchId, lang === 'en' ? `Synced +${result.addedCount}` : `同步新增 ${result.addedCount} 项`);
    }
    return { batchId: result.batchId, addedCount: result.addedCount };
  }, [state, lang, soundEnabled, triggerBatchSweep, showToast]);

  const handleCommitScreenshotBatch = useCallback(async (souvenirIds: string[], label: string) => {
    const store = storeRef.current;
    if (!store || !state) return { batchId: '', addedCount: 0 };
    const existing = new Set(state.souvenirs);
    const addedIds = souvenirIds.filter(id => !existing.has(id));
    const result = await store.applyBatch(
      { souvenirs: souvenirIds },
      { additiveOnly: true, source: 'recognizer', label },
    );
    setState(result.state);
    if (result.addedCount > 0) {
      triggerBatchSweep(addedIds);
      if (soundEnabled) playStampSound();
      showToast(
        result.batchId,
        lang === 'en'
          ? `${label}: +${result.addedCount} souvenirs`
          : `${label}：入藏 ${result.addedCount} 件纪念品`,
      );
    }
    return { batchId: result.batchId, addedCount: result.addedCount };
  }, [state, lang, soundEnabled, triggerBatchSweep, showToast]);

  const handleUndoBatch = useCallback(async (batchId: string) => {
    const store = storeRef.current;
    if (!store) return;
    const nextState = await store.undo(batchId);
    setState(nextState);
    setToast(prev => prev?.token === batchId ? null : prev);
  }, []);

  const handleSetNickname = useCallback(async (name: string) => {
    const store = storeRef.current;
    if (!store) return;
    const nextState = await store.setNickname(name);
    setState(nextState);
  }, []);

  const handlePreviewImport = useCallback((raw: string): ImportPreview => {
    const store = storeRef.current;
    if (!store) return { ok: false, error: lang === 'en' ? 'Save store is not ready yet' : '存档系统尚未就绪' };
    return store.previewImport(raw);
  }, [lang]);

  const handleCommitImport = useCallback(async (preview: ImportPreview, mode: 'merge' | 'replace') => {
    const store = storeRef.current;
    if (!store) return;
    if (!preview.ok || (mode === 'replace' && preview.source !== 'json')) throw new Error('INVALID_PREVIEW');
    const nextState = await store.commitImport(preview, mode, preview.baseRevision);
    setState(nextState);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const handleExportJson = useCallback(() => {
    return storeRef.current?.exportJson() ?? '';
  }, []);

  const handleInspect = useCallback((target: InspectTarget) => {
    ensureCatalogFull();
    setDeskTarget(target);
    setDeskFlipped(false);
  }, [ensureCatalogFull]);

  const handleInspectCard = useCallback((kind: 'antique' | 'souvenir', id: string) => {
    handleInspect({ kind, id });
  }, [handleInspect]);

  const handleSelectHero = useCallback((heroId: string) => {
    setSelectedHeroId(heroId);
    setMobileDrawerOpen(false);
  }, []);

  useEffect(() => {
    if (!selectedHeroId) return;
    setRecentHeroIds(prev => {
      if (prev[0] === selectedHeroId) return prev;
      const next = [selectedHeroId, ...prev.filter(id => id !== selectedHeroId)].slice(0, 6);
      saveRecentHeroes(next);
      return next;
    });
  }, [selectedHeroId]);

  const companion = useCompanion(selectedHeroId, sessionRoutes, (h,r)=>{
    if(!catalog?.heroes.some(x=>x.id===h))return;
    if(r&&catalogFull&&!catalogFull.heroDetails[h]?.buildRoutes?.some(x=>x.id===r))r=undefined;
    handleSelectHero(h);
    setSessionRoutes(prev=>{const next={...prev}; if(r) next[h]=r; else delete next[h];return next});
    setActiveSection('routes'); setDeskTarget(null); setDeskFlipped(false);
  });
  const companionRef = useRef(companion);
  companionRef.current=companion;
  const [inspectionNote,setInspectionNote]=useState<{id:string;zh?:string;en?:string}|null>(null);

  const handleJumpToRoute = useCallback((heroId: string, routeId: string) => {
    setDeskTarget(null);
    setDeskFlipped(false);
    setSessionRoutes(prev => ({ ...prev, [heroId]: routeId }));
    setSelectedHeroId(heroId);
    if (companionRef.current.view.tab!=='collection') companionRef.current.go({tab:'build',stage:'early',mode:'guide'},heroId,routeId);
    setRouteJumpNonce(prev => prev + 1);
    setMobileDrawerOpen(false);
    setActiveSection('routes');
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      window.requestAnimationFrame(() => {
        document.getElementById('mv-sec-routes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, []);

  const handleJumpSection = useCallback((key: SectionKey) => {
    setActiveSection(key);
    if (typeof document !== 'undefined') {
      document.getElementById(`mv-sec-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const triggerMobileSwitchFeedback = useCallback((hero: HeroLite, dir: -1 | 1) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    } catch {
      // Haptic feedback is strictly optional.
    }
    if (swipeFeedbackTimerRef.current !== null) {
      window.clearTimeout(swipeFeedbackTimerRef.current);
    }
    setSwitchFeedback({ heroName: pickName(lang, hero), dir });
    swipeFeedbackTimerRef.current = window.setTimeout(() => {
      swipeFeedbackTimerRef.current = null;
      setSwitchFeedback(null);
    }, 900);
  }, [lang]);

  const handleStepHero = useCallback((delta: -1 | 1, withFeedback = false) => {
    if (!catalog || catalog.heroes.length === 0) return;
    const idx = catalog.heroes.findIndex(hero => hero.id === selectedHeroId);
    const currentIdx = idx === -1 ? 0 : idx;
    const nextIdx = (currentIdx + delta + catalog.heroes.length) % catalog.heroes.length;
    const nextHero = catalog.heroes[nextIdx];
    setDeskTarget(null);
    setInspectionNote(null);
    setDeskFlipped(false);
    setSelectedHeroId(nextHero.id);
    if (withFeedback) triggerMobileSwitchFeedback(nextHero, delta);
  }, [catalog, selectedHeroId, triggerMobileSwitchFeedback]);

  const handleMobileStripTouchStart = useCallback((event: TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleMobileStripTouchEnd = useCallback((event: TouchEvent) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dy) < 32) {
      suppressBtnClickUntilRef.current = Date.now() + 350;
      handleStepHero(dx < 0 ? 1 : -1, true);
    }
  }, [handleStepHero]);

  const handleMobileStripTouchCancel = useCallback(() => {
    swipeStartRef.current = null;
  }, []);

  const handleOpenSync = useCallback(() => {
    ensureItemIdMap();
    setSyncOpen(true);
  }, [ensureItemIdMap]);

  const handleOpenScreenshot = useCallback(() => {
    ensureTemplates();
    setScreenshotOpen(true);
  }, [ensureTemplates]);

  const handleOpenPoster = useCallback((tab: 'poster' | 'compare' | 'backup' = 'poster') => {
    setPosterTab(tab);
    setPosterOpen(true);
    void reloadSave();
  }, [reloadSave]);

  const handleSearchPick = useCallback((hit: SearchHit) => {
    if (hit.kind === 'hero') {
      if (companionRef.current.view.tab!=='collection' && !overlayMode) {
        companionRef.current.go({tab:'build',mode:'guide',stage:'early'},hit.id);return;
      }
      setSelectedHeroId(hit.id);
      setDeskTarget(null);
      return;
    }
    if(!overlayMode && companionRef.current.view.tab!=='collection'){
      setInspectionNote(null);handleInspect({kind:hit.kind,id:hit.id});return;
    }
    if (hit.kind === 'antique') {
      const antique = lookup.antiques.get(hit.id);
      if (antique && antique.heroes.length > 0 && !antique.heroes.includes(selectedHeroId)) {
        setSelectedHeroId(antique.heroes[0]);
      }
      if (!overlayMode) handleInspect({ kind: 'antique', id: hit.id });
      return;
    }
    const souvenir = lookup.souvenirs.get(hit.id);
    if (souvenir) {
      const ownerHero = souvenir.mainHeroes[0] ?? souvenir.flexHeroes[0] ?? souvenir.exclusiveTo;
      if (ownerHero && ownerHero !== selectedHeroId) {
        setSelectedHeroId(ownerHero);
      }
    }
    if (!overlayMode) handleInspect({ kind: 'souvenir', id: hit.id });
  }, [lookup, selectedHeroId, overlayMode, handleInspect]);

  const currentHero = useMemo(() => {
    if (!catalog) return null;
    return catalog.heroes.find(hero => hero.id === selectedHeroId) ?? catalog.heroes[0] ?? null;
  }, [catalog, selectedHeroId]);

  const currentTrackedRouteId = currentHero ? (trackedRouteMap[currentHero.id] ?? null) : null;

  const anyModalOpen = !!companion.sheet || searchOpen || helpOpen || syncOpen || screenshotOpen || posterOpen || freshnessOpen;

  useHotkeys({
    onSearch: () => setSearchOpen(true),
    onToggleOverlay: () => {
      ensureCatalogFull();
      setDeskTarget(null);
      setOverlayMode(prev => !prev);
    },
    onPrevHero: () => handleStepHero(-1),
    onNextHero: () => handleStepHero(1),
    onFlip: () => {
      if (deskTarget) setDeskFlipped(prev => !prev);
    },
    canStampActive: deskTarget ? deskTarget.kind !== 'item' : (overlayMode || companion.view.tab === 'collection'),
    onStampActive: () => {
      if (deskTarget) {
        if (deskTarget.kind === 'antique' || deskTarget.kind === 'souvenir') {
          handleStamp(deskTarget.kind, deskTarget.id);
        }
        return;
      }
      if (!currentHero || !state) return;
      const firstMissingAntique = currentHero.antiques.find(id => !state.antiques.includes(id));
      if (firstMissingAntique) {
        handleStamp('antique', firstMissingAntique);
        return;
      }
      const firstMissingSouvenir = currentHero.mainSouvenirs.find(id => !state.souvenirs.includes(id));
      if (firstMissingSouvenir) {
        handleStamp('souvenir', firstMissingSouvenir);
      }
    },
    onPinActive: () => {
      if (deskTarget && deskTarget.kind !== 'item') handleTogglePin(deskTarget.id);
    },
    onUndo: () => {
      if (toast) handleUndoToken(toast.token);
    },
    onHelp: () => setHelpOpen(prev => !prev),
    onEscape: () => {
      if (freshnessOpen) setFreshnessOpen(false);
      else if (helpOpen) setHelpOpen(false);
      else if (searchOpen) setSearchOpen(false);
      else if (syncOpen) setSyncOpen(false);
      else if (screenshotOpen) setScreenshotOpen(false);
      else if (posterOpen) setPosterOpen(false);
      else if (deskTarget) setDeskTarget(null);
      else if (mobileDrawerOpen) setMobileDrawerOpen(false);
      else if (overlayMode) setOverlayMode(false);
    },
  }, anyModalOpen);

  const heroDetail = currentHero && catalogFull ? catalogFull.heroDetails[currentHero.id] : undefined;

  const mobileQuickHeroes = useMemo(() => {
    if (!catalog) return [];
    const heroById = new Map<string, HeroLite>(catalog.heroes.map(hero => [hero.id, hero]));
    const out: Array<{ hero: HeroLite; badge: string }> = [];
    const seen = new Set<string>();
    for (const rec of recommendations.slice(0, 3)) {
      if (seen.has(rec.heroId)) continue;
      seen.add(rec.heroId);
      out.push({ hero: rec.hero, badge: t(lang, 'mobile.recBadge') });
    }
    for (const id of recentHeroIds) {
      if (seen.has(id)) continue;
      const hero = heroById.get(id);
      if (!hero) continue;
      seen.add(id);
      out.push({ hero, badge: t(lang, 'mobile.recentBadge') });
      if (out.length >= 6) break;
    }
    return out;
  }, [catalog, recommendations, recentHeroIds, lang]);

  const heroGearEntries = useMemo(() => {
    if (!heroDetail) return [];
    const combined: Array<{ id: string; isAntique: boolean; role: 'core' | 'flex' }> = [
      ...heroDetail.coreItems.slice(0, 6).map(item => ({ ...item, role: 'core' as const })),
      ...heroDetail.flexItems.slice(0, 4).map(item => ({ ...item, role: 'flex' as const })),
    ];
    const seen = new Set<string>();
    const out: Array<{
      id: string;
      inspectKind: 'antique' | 'item';
      role: 'core' | 'flex';
      isAntique: boolean;
      name: string;
      sprite?: SpriteRect;
      cost?: number;
      summary: string;
    }> = [];
    for (const entry of combined) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      if (entry.isAntique || lookup.antiques.has(entry.id)) {
        const ant = lookup.antiques.get(entry.id);
        const detail = catalogFull?.antiqueDetails[entry.id];
        const summary = pickText(lang, detail?.summary, detail?.summaryEn)
          || pickList(lang, detail?.descBlocks, detail?.descBlocksEn)[0]
          || pickList(lang, detail?.stats, detail?.statsEn).join(' · ')
          || '';
        out.push({
          id: entry.id,
          inspectKind: 'antique',
          role: entry.role,
          isAntique: true,
          name: ant ? pickName(lang, ant) : entry.id,
          sprite: ant?.sprite,
          cost: ant?.totalCost,
          summary,
        });
      } else {
        const item = catalogFull?.items[entry.id];
        const comp = catalogFull?.components[entry.id];
        const resolved = item ?? comp;
        const summary = item
          ? (pickList(lang, item.descBlocks, item.descBlocksEn)[0]
            || pickList(lang, item.stats, item.statsEn).join(' · ')
            || '')
          : '';
        out.push({
          id: entry.id,
          inspectKind: 'item',
          role: entry.role,
          isAntique: false,
          name: resolved ? pickName(lang, resolved) : entry.id,
          sprite: resolved?.sprite,
          cost: resolved?.cost,
          summary,
        });
      }
    }
    return out;
  }, [heroDetail, lookup.antiques, catalogFull, lang]);

  const cardMetaMap = useMemo(() => {
    const antiqueSummary = new Map<string, string>();
    const souvenirSummary = new Map<string, string>();
    const synergyCounts = new Map<string, number>();
    if (!currentHero || !catalog) return { antiqueSummary, souvenirSummary, synergyCounts };

    for (const id of currentHero.antiques) {
      const detail = catalogFull?.antiqueDetails[id];
      const text = pickText(lang, detail?.summary, detail?.summaryEn)
        || pickList(lang, detail?.descBlocks, detail?.descBlocksEn)[0]
        || pickList(lang, detail?.stats, detail?.statsEn).join(' · ')
        || '';
      if (text) antiqueSummary.set(id, text);
      if (catalogFull) {
        const count = countSynergiesForId('antique', id, catalog, catalogFull);
        if (count > 0) synergyCounts.set(`antique:${id}`, count);
      }
    }

    const souvIds = new Set([...currentHero.mainSouvenirs, ...currentHero.flexSouvenirs]);
    for (const id of souvIds) {
      const detail = catalogFull?.souvenirDetails[id];
      const lite = lookup.souvenirs.get(id);
      const text = pickText(lang, detail?.summary, detail?.summaryEn)
        || pickList(lang, detail?.descBlocks, detail?.descBlocksEn)[0]
        || (lite?.keywords ? lite.keywords.slice(0, 48) : '');
      if (text) souvenirSummary.set(id, text);
      if (catalogFull) {
        const count = countSynergiesForId('souvenir', id, catalog, catalogFull);
        if (count > 0) synergyCounts.set(`souvenir:${id}`, count);
      }
    }

    return { antiqueSummary, souvenirSummary, synergyCounts };
  }, [currentHero, catalog, catalogFull, lookup.souvenirs, lang]);

  if (bootError) {
    return (
      <div
        class="mv-boot-error"
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          backgroundColor: 'var(--ebony, #14100d)',
          color: 'var(--ivory, #f0e6d2)',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: '20px', color: 'var(--brass, #d4b16a)', marginBottom: '10px' }}>
          {isEn ? 'Midway Vault' : '迷乱奇境 · 奇珍藏馆'}
        </h1>
        <p style={{ fontSize: '14px', color: 'var(--dust, #a59882)' }}>{bootError}</p>
        <button type="button" class="mv-btn" onClick={() => window.location.reload()}>
          {isEn ? 'Reload the catalog' : '重新加载藏馆'}
        </button>
      </div>
    );
  }

  if (!catalog || !searchIndex || !state) {
    return (
      <div
        class="mv-boot-loading"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--ebony, #14100d)',
          color: 'var(--brass, #d4b16a)',
          fontSize: '14px',
          letterSpacing: '0.08em',
        }}
      >
        {isEn ? 'Opening Midway Vault...' : '正在开启奇珍藏馆…'}
      </div>
    );
  }

  const guideUnavailable = guideRequest === false || (guideRequest && catalogFull &&
    !catalogFull.heroDetails[guideRequest.hero]?.buildRoutes?.some(route => route.id === guideRequest.id));
  const saveNotice = <>
    {guideUnavailable && <aside class="mv-storage-banner" role="status">
      <span>{isEn ? 'That build is unavailable. Showing the current guide.' : '这条流派链接已失效，已打开现有攻略。'}</span>
      <button type="button" onClick={() => setGuideRequest(null)}>{isEn ? 'Dismiss' : '知道了'}</button>
    </aside>}
    {detailsFailed && <aside class="mv-storage-banner" role="status">
      <span>{window.__MIDWAY_INLINE_BUNDLE__
        ? (isEn ? 'Details unavailable. Open this file in a recent browser.' : '无法解压详情，请用新版浏览器打开离线文件。')
        : (isEn ? 'Details could not load. Your collection is still available.' : '流派和装备详情加载失败，仍可记录收藏。')}</span>
      <button type="button" onClick={ensureCatalogFull}>{isEn ? 'Retry' : '重试'}</button>
    </aside>}
    {recovery && <aside class="mv-storage-banner" role="alert">
      <span>{recovery === 'merged'
        ? (isEn ? 'Two saves were merged. Review and back up.' : '发现两份独立进度，已保留双方收藏。请核对并备份。')
        : (isEn ? 'A local copy was damaged. Check progress before saving.' : '发现损坏的本地副本，请核对进度，必要时从备份恢复。')}</span>
      <button type="button" onClick={() => { setOverlayMode(false); handleOpenPoster('backup'); }}>{isEn ? 'Back up' : '存档'}</button>
      <button type="button" aria-label={isEn ? 'Dismiss' : '关闭提示'} onClick={() => setRecovery(null)}>×</button>
    </aside>}
    {storageMode !== 'idb' && (
    <aside class={`mv-storage-banner ${storageMode === 'memory_only' ? 'is-temporary' : ''}`}
      role={storageMode === 'memory_only' ? 'alert' : 'status'}>
      <span>{storageMode === 'memory_only'
        ? (isEn ? 'Unsaved. Back up before leaving.' : '仅本页有效，关闭会丢失进度')
        : (isEn ? 'Only one local copy. Export your save.' : '仅一份本机存档可用，建议备份')}</span>
      <button type="button" onClick={() => { setOverlayMode(false); handleOpenPoster('backup'); }}>{isEn ? 'Back up' : '去备份'}</button>
    </aside>
    )}
  </>;
  const undoToast = toast && !posterOpen && !screenshotOpen && (
    <div class={`mv-undo-toast ${overlayMode ? 'is-overlay' : ''}`} role="status" aria-live="polite">
      <span>{storageMode === 'memory_only' ? (isEn ? 'Unsaved · ' : '仅本页 · ') : ''}{toast.message}</span>
      <button type="button" onClick={() => { handleUndoToken(toast.token); if (syncOpen) setSyncOpen(false); }}>
        {isEn ? 'Undo' : '撤销'}{!isMobile && !syncOpen && ' (Z)'}
      </button>
    </div>
  );

  if (overlayMode) {
    return (
      <>
        {saveNotice}
        {undoToast}
        <OverlayTable
          lang={lang}
          trackedRouteId={currentTrackedRouteId}
          sessionRouteId={sessionRoutes[selectedHeroId]}
          onToggleLang={handleToggleLang}
          catalog={catalog}
          catalogFull={catalogFull}
          state={state}
          selectedHeroId={selectedHeroId}
          onSelectHero={handleSelectHero}
          onStamp={handleStamp}
          onExitOverlay={() => setOverlayMode(false)}
          searchIndex={searchIndex}
          shareCode={shareCode}
        />
        <SearchModal
          open={searchOpen}
          lang={lang}
          onClose={() => setSearchOpen(false)}
          searchIndex={searchIndex}
          catalog={catalog}
          onPick={handleSearchPick}
        />
        <ShortcutHelp open={helpOpen} lang={lang} onClose={() => setHelpOpen(false)} />
      </>
    );
  }

  const isNewcomer = countTotalCollected(state) === 0;
  const sampleLow = currentHero ? currentHero.highRankGames > 0 && currentHero.highRankGames < 30 : false;
  const antiqueSet = new Set(state.antiques);
  const souvenirSet = new Set(state.souvenirs);
  const pinSet = new Set(state.pins);

  const recommendedAntiques = new Set(heroDetail?.buildRoutes?.flatMap(route => route.stages.antiques.map(slot => slot.id)));
  const recommendedSouvenirs = new Set(heroDetail?.buildRoutes?.flatMap(route => route.keySouvenirs));

  const normalizedQuickFilter = quickEffectFilter.trim().toLowerCase();
  const quickFilterDisplay = isEn
    ? (QUICK_FILTER_EN[quickEffectFilter] ?? quickEffectFilter)
    : quickEffectFilter;
  const matchesQuickFilter = (entry: SouvenirLite): boolean => {
    if (!normalizedQuickFilter) return true;
    return entry.keywords.toLowerCase().includes(normalizedQuickFilter)
      || entry.name.toLowerCase().includes(normalizedQuickFilter)
      || entry.nameEn.toLowerCase().includes(normalizedQuickFilter);
  };

  const matchesCardFilter = (kind: 'antique' | 'souvenir', id: string): boolean => {
    if (cardFilter === 'missing') {
      return kind === 'antique' ? !antiqueSet.has(id) : !souvenirSet.has(id);
    }
    if (cardFilter === 'recommended') {
      return (kind === 'antique' ? recommendedAntiques : recommendedSouvenirs).has(id);
    }
    return true;
  };

  const heroAntiques = currentHero
    ? currentHero.antiques
      .map(id => lookup.antiques.get(id))
      .filter((entry): entry is AntiqueLite => Boolean(entry))
      .filter(entry => matchesCardFilter('antique', entry.id))
    : [];

  const mainSouvenirs = currentHero
    ? currentHero.mainSouvenirs
      .map(id => lookup.souvenirs.get(id))
      .filter((entry): entry is SouvenirLite => Boolean(entry))
      .filter(entry => matchesCardFilter('souvenir', entry.id) && matchesQuickFilter(entry))
    : [];

  const flexSouvenirs = currentHero
    ? currentHero.flexSouvenirs
      .map(id => lookup.souvenirs.get(id))
      .filter((entry): entry is SouvenirLite => Boolean(entry))
      .filter(entry => matchesCardFilter('souvenir', entry.id) && matchesQuickFilter(entry))
    : [];

  const heroAntiqueTotal = currentHero ? currentHero.antiques.length : 0;
  const heroAntiqueOwned = currentHero
    ? currentHero.antiques.filter(id => antiqueSet.has(id)).length
    : 0;
  const heroSouvPoolSet = currentHero
    ? new Set([...currentHero.mainSouvenirs, ...currentHero.flexSouvenirs])
    : new Set<string>();
  const heroSouvTotal = heroSouvPoolSet.size;
  let heroSouvOwned = 0;
  for (const id of heroSouvPoolSet) {
    if (souvenirSet.has(id)) heroSouvOwned += 1;
  }
  const heroProgressTotal = heroAntiqueTotal + heroSouvTotal;
  const heroProgressDone = heroAntiqueOwned + heroSouvOwned;
  const heroProgressPct = heroProgressTotal > 0
    ? Math.round((heroProgressDone / heroProgressTotal) * 100)
    : 0;
  const fixedAvailability = currentHero ? defaultAvailable(currentHero) : false;
  const isHeroOwned = currentHero ? (fixedAvailability || state.ownedHeroes.includes(currentHero.id)) : false;
  const isHeroN5 = currentHero ? state.n5Heroes.includes(currentHero.id) : false;

  const freshnessGameVersion = sourceManifest?.gameVersion || catalog.meta.gameVersion;
  const freshnessDate = sourceManifest?.dataUpdated
    || (sourceManifest?.generatedAt ? sourceManifest.generatedAt.slice(0, 10) : '')
    || catalog.meta.dataUpdated;
  const dataAgeDays = computeDataAgeDays(freshnessDate);
  const isDataFresh = dataAgeDays !== null && dataAgeDays <= 7;

  const freshnessPill = (
    <button
      type="button"
      class="mv-freshness-pill"
      aria-label={t(lang, 'freshness.aria', { game: freshnessGameVersion, date: freshnessDate })}
      onClick={() => setFreshnessOpen(true)}
    >
      <span
        class={isDataFresh ? 'mv-freshness-dot is-fresh' : 'mv-freshness-dot is-stale'}
        aria-hidden="true"
      />
      <span>{t(lang, 'freshness.pill', { game: freshnessGameVersion, date: freshnessDate })}</span>
    </button>
  );

  const heroSummary = pickText(lang, heroDetail?.summary, heroDetail?.summaryEn);
  const coreGearCount = heroGearEntries.filter(entry => entry.role === 'core').length;
  const flexGearCount = heroGearEntries.filter(entry => entry.role === 'flex').length;

  return (
    <div
      class={(isMobile ? 'mv-app mv-app-mobile' : 'mv-app')+(companion.view.tab==='collection'?' tv-classic':' tv-active')}
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--ebony, #14100d)',
        color: 'var(--ivory, #f0e6d2)',
        paddingBottom: isMobile && companion.view.tab==='collection' ? '64px' : '0',
      }}
    >
      {saveNotice}
      {rawIncomingCode && !incomingFriendCode && !friendBannerDismissed && (
        <div class="mv-storage-banner" role="alert">
          <span>{isEn ? 'Invalid link. Your save is unchanged.' : '对卡链接不完整或已损坏，本机进度未改动。'}</span>
          <button type="button" onClick={() => setFriendBannerDismissed(true)}>{isEn ? 'Dismiss' : '知道了'}</button>
        </div>
      )}

      {incomingFriendCode && !friendBannerDismissed && (
        <div
          class="mv-friend-banner"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '8px 16px',
            backgroundColor: 'rgba(47, 92, 82, 0.28)',
            borderBottom: '1px solid var(--verdigris, #4d9a84)',
            color: 'var(--ivory, #f0e6d2)',
            fontSize: '13px',
          }}
        >
          <button
            type="button"
            onClick={() => handleOpenPoster('compare')}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--ivory, #f0e6d2)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
              textAlign: 'left',
            }}
          >
            {isEn
              ? 'Viewing a friend’s vault · Click to compare (read-only preview)'
              : '正在浏览好友藏馆 · 点此对卡（只读预览，不覆盖本地存档）'}
          </button>
          <button
            type="button"
            aria-label={isEn ? 'Dismiss friend banner' : '关闭好友提示'}
            onClick={() => setFriendBannerDismissed(true)}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--dust, #a59882)',
              fontSize: '16px',
              lineHeight: 1,
              cursor: 'pointer',
              padding: '0 4px',
            }}
          >
            ×
          </button>
        </div>
      )}

      {currentHero && <Companion m={companion} hero={currentHero} cat={catalog} full={catalogFull}
        state={state} active={sessionRoutes[currentHero.id]} tracked={currentTrackedRouteId} idx={searchIndex}
        en={isEn} sound={soundEnabled} recent={recentHeroIds} onTrack={handleTrackRoute} onPin={handleTogglePin}
        onStamp={handleStamp}
        inspect={(target,note)=>{setInspectionNote(note?{id:target.id,zh:note.note,en:note.noteEn}:null);handleInspect(target)}}
        closeInspection={()=>{setDeskTarget(null);setInspectionNote(null)}}
        tools={{
          search:()=>setSearchOpen(true),sync:handleOpenSync,scan:handleOpenScreenshot,
          poster:()=>handleOpenPoster('poster'),backup:()=>handleOpenPoster('backup'),compare:()=>handleOpenPoster('compare'),
          lang:handleToggleLang,overlay:()=>{ensureCatalogFull();setDeskTarget(null);setOverlayMode(true)},
          data:()=>setFreshnessOpen(true),help:()=>setHelpOpen(true),sound:()=>setSoundEnabled(prev=>!prev),
          retry:ensureCatalogFull
        }} />}
      {companion.view.tab==='collection' && <>
      <CabinetHeader
        catalog={catalog}
        state={state}
        isNewcomer={isNewcomer}
        expanded={headerExpanded}
        lang={lang}
        onToggleLang={handleToggleLang}
        onToggleExpand={() => setHeaderExpanded(prev => !prev)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenOverlay={() => {
          ensureCatalogFull();
          setDeskTarget(null);
          setOverlayMode(true);
        }}
        onOpenSync={handleOpenSync}
        onOpenScreenshot={handleOpenScreenshot}
        onOpenPoster={() => handleOpenPoster('poster')}
        onOpenBackup={() => handleOpenPoster('backup')}
        onSelectAntique={id => handleInspect({ kind: 'antique', id })}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(prev => !prev)}
        batchSweepIds={batchSweepIds}
      />

      {currentHero && (
        <div class="mv-mobile-hero-strip" role="region" aria-label={t(lang, 'mobile.quickPick')}>
          <div
            class="mv-mhs-main"
            onTouchStart={handleMobileStripTouchStart}
            onTouchEnd={handleMobileStripTouchEnd}
            onTouchCancel={handleMobileStripTouchCancel}
          >
            <button
              type="button"
              class={switchFeedback ? 'mv-mhs-btn is-switched' : 'mv-mhs-btn'}
              onClick={() => {
                if (Date.now() < suppressBtnClickUntilRef.current) {
                  suppressBtnClickUntilRef.current = 0;
                  return;
                }
                setMobileDrawerOpen(true);
              }}
              aria-expanded={mobileDrawerOpen}
              aria-haspopup="dialog"
              aria-label={`${pickName(lang, currentHero)} — ${t(lang, 'mobile.allHeroesSub', { count: catalog.heroes.length })}`}
              title={`${pickName(lang, currentHero)} — ${t(lang, 'mobile.switchHero', { count: catalog.heroes.length })}`}
            >
              <span class="mv-mhs-face" aria-hidden="true">
                <FluidSprite rect={currentHero.sprite} sheets={catalog.sheets} />
              </span>
              <span class="mv-mhs-text">
                <span class="mv-mhs-name">{pickName(lang, currentHero)}</span>
                <span class={switchFeedback ? 'mv-mhs-sub is-feedback' : 'mv-mhs-sub'}>
                  {switchFeedback
                    ? `${switchFeedback.dir < 0 ? '‹ ' : ''}${t(lang, 'mobile.switchedTo', { name: switchFeedback.heroName })}${switchFeedback.dir > 0 ? ' ›' : ''}`
                    : t(lang, 'mobile.allHeroesSub', { count: catalog.heroes.length })}
                </span>
              </span>
              <span class="mv-mhs-cta" aria-hidden="true">{t(lang, 'mobile.switchCta')}</span>
            </button>
            <div class="mv-mhs-nav">
              <button
                type="button"
                aria-label={t(lang, 'mobile.prevHero')}
                onClick={() => handleStepHero(-1, true)}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label={t(lang, 'mobile.nextHero')}
                onClick={() => handleStepHero(1, true)}
              >
                ›
              </button>
            </div>
          </div>
          {mobileQuickHeroes.length > 0 && (
            <div class="mv-mhs-quick-row">
              <span class="mv-mhs-quick-label" aria-hidden="true">{t(lang, 'mobile.quickLabel')}</span>
              <div class="mv-mhs-quick" role="group" aria-label={t(lang, 'mobile.quickPick')}>
                {mobileQuickHeroes.map(item => (
                  <button
                    key={item.hero.id}
                    type="button"
                    class={item.hero.id === currentHero.id ? 'is-active' : undefined}
                    aria-pressed={item.hero.id === currentHero.id}
                    aria-label={`${pickName(lang, item.hero)} (${item.badge})`}
                    title={`${pickName(lang, item.hero)} · ${item.badge}`}
                    onClick={() => {
                      handleSelectHero(item.hero.id);
                      if (item.hero.id !== currentHero.id) {
                        triggerMobileSwitchFeedback(item.hero, 1);
                      }
                    }}
                  >
                    <span class="mv-mhs-pill-face" aria-hidden="true">
                      <FluidSprite rect={item.hero.sprite} sheets={catalog.sheets} />
                    </span>
                    <span class="mv-mhs-pill-name">{pickShortHeroName(lang, item.hero)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div
        class="mv-workspace"
        style={{
          flex: 1,
          display: 'flex',
          minWidth: 0,
          position: 'relative',
        }}
      >
        <HeroNav
          heroes={catalog.heroes}
          sheets={catalog.sheets}
          state={state}
          selectedHeroId={currentHero?.id ?? ''}
          lang={lang}
          onSelectHero={handleSelectHero}
          onToggleOwned={handleToggleOwned}
          onToggleN5={handleToggleN5}
          recommendations={recommendations}
          mobileDrawerOpen={mobileDrawerOpen}
          onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
          onQuickFilter={query => {
            setQuickEffectFilter(prev => (prev === query ? '' : query));
            setHeroExpanded(true);
            setMobileDrawerOpen(false);
          }}
        />

        <main
          class="mv-main"
          style={{
            flex: 1,
            minWidth: 0,
            padding: isMobile ? '12px' : '14px 20px 26px',
          }}
        >
          {currentHero && (
            <>
              {isMobile && <button type="button" class="mv-hero-fold" aria-expanded={heroExpanded}
                aria-controls="mv-hero-facts" onClick={() => setHeroExpanded(prev => !prev)}>
                <span>{isEn ? `Antiques ${heroAntiqueOwned}/${heroAntiqueTotal} · Souvenirs ${heroSouvOwned}/${heroSouvTotal}`
                  : `古董 ${heroAntiqueOwned}/${heroAntiqueTotal} · 纪念品 ${heroSouvOwned}/${heroSouvTotal}`}</span>
                {isHeroN5 && <b>N5 ✓</b>}
                <strong>{quickEffectFilter || cardFilter !== 'all' ? (isEn ? 'Filtered' : '已筛选')
                  : (isEn ? 'Stats & filters' : '记录与筛选')} {heroExpanded ? '−' : '＋'}</strong>
              </button>}
              <section
                id="mv-hero-facts"
                class="mv-hero-banner"
                hidden={isMobile && !heroExpanded}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '10px 14px',
                  marginBottom: '12px',
                  borderRadius: '8px',
                  border: '1px solid var(--brass-line, #4f3f28)',
                  backgroundColor: 'var(--cabinet, #1c1814)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                  {isMobile ? (
                    <button
                      type="button"
                      class="mv-hero-banner-avatar mv-hero-banner-avatar-btn"
                      aria-label={`${pickName(lang, currentHero)} — ${t(lang, 'mobile.openHeroDrawer')}`}
                      title={t(lang, 'mobile.openHeroDrawer')}
                      onClick={() => setMobileDrawerOpen(true)}
                    >
                      <FluidSprite rect={currentHero.sprite} sheets={catalog.sheets} />
                    </button>
                  ) : (
                    <span
                      class="mv-hero-banner-avatar"
                      aria-hidden="true"
                    >
                      <FluidSprite rect={currentHero.sprite} sheets={catalog.sheets} />
                    </span>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--ivory, #f0e6d2)' }}>
                        {pickName(lang, currentHero)}
                      </h2>
                      <span style={{ fontSize: '12px', color: 'var(--dust, #a59882)' }}>
                        {isEn ? currentHero.name : currentHero.nameEn}
                      </span>
                      <span
                        style={{
                          padding: '1px 7px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          border: sampleLow
                            ? '1px solid var(--wax, #b04b3a)'
                            : '1px solid var(--brass-line, #4f3f28)',
                          color: sampleLow ? 'var(--wax, #e07b69)' : 'var(--verdigris, #7cbda9)',
                        }}
                      >
                        {isEn
                          ? `High-rank games ${currentHero.highRankGames}${sampleLow ? ' · Low' : ''}`
                          : `高分段对局 ${currentHero.highRankGames}${sampleLow ? ' · 样本少' : ''}`}
                      </span>
                    </div>
                    {heroSummary && (
                      <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--dust, #b7aa92)' }}>
                        <RichText
                          text={heroSummary}
                          lang={lang}
                          entities={entityLookup}
                          onInspect={handleInspect}
                        />
                      </p>
                    )}
                    <div class="mv-hero-source-note" style={{ marginTop: '4px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '11px', color: 'var(--muted, #a1927a)' }}>
                      {freshnessPill}
                      <span>v{catalog.meta.catalogVersion}</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  {quickEffectFilter && (
                    <button
                      type="button"
                      onClick={() => setQuickEffectFilter('')}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '5px',
                        border: '1px solid var(--verdigris, #4d9a84)',
                        backgroundColor: 'rgba(47, 92, 82, 0.25)',
                        color: 'var(--ivory, #f0e6d2)',
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      {isEn ? `Tag: ${quickFilterDisplay} ×` : `效果筛选：${quickFilterDisplay} ×`}
                    </button>
                  )}
                  <div class="mv-filter-pills" role="group" aria-label={t(lang, 'filter.groupAria')}>
                    {(
                      [
                        { mode: 'all', labelKey: 'filter.all' },
                        { mode: 'missing', labelKey: 'filter.missing' },
                        { mode: 'recommended', labelKey: 'filter.recommended' },
                      ] as ReadonlyArray<{ mode: CardFilterMode; labelKey: string }>
                    ).map(pill => {
                      const active = cardFilter === pill.mode;
                      return (
                        <button
                          key={pill.mode}
                          type="button"
                          class={active ? 'mv-filter-pill is-active' : 'mv-filter-pill'}
                          aria-pressed={active}
                          onClick={() => setCardFilter(prev => (pill.mode !== 'all' && prev === pill.mode ? 'all' : pill.mode))}
                        >
                          {t(lang, pill.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenPoster('compare')}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '5px',
                      border: '1px solid var(--brass-line, #4f3f28)',
                      backgroundColor: 'var(--ebony, #14100d)',
                      color: 'var(--brass, #d4b16a)',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {isEn ? 'Compare' : '好友对卡'}
                  </button>
                </div>

                <div class="mv-hero-progress" style={{ flex: '1 1 100%' }}>
                  <span class="mv-hero-progress-label">
                    {t(lang, 'hero.progressLabel', {
                      aDone: heroAntiqueOwned,
                      aTotal: heroAntiqueTotal,
                      sDone: heroSouvOwned,
                      sTotal: heroSouvTotal,
                    })}
                  </span>
                  <div
                    class="mv-hero-progress-bar"
                    role="progressbar"
                    aria-valuenow={heroProgressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={t(lang, 'hero.progressLabel', {
                      aDone: heroAntiqueOwned,
                      aTotal: heroAntiqueTotal,
                      sDone: heroSouvOwned,
                      sTotal: heroSouvTotal,
                    })}
                  >
                    <div
                      class="mv-hero-progress-fill"
                      style={{ width: `${heroProgressPct}%` }}
                    />
                  </div>
                  {(currentHero.unlock === 'unlisted' || currentHero.unlock === 'story') && (
                    <p class="mv-unlock-note">
                      {currentHero.unlock === 'unlisted'
                        ? (isEn ? 'No cog price listed. Check in game, then mark ownership here. Only the JSON backup keeps this ownership mark.'
                          : '活动表未列齿轮价。请按游戏内情况标记拥有，这一项随 JSON 备份保存，不写入对卡码。')
                        : (isEn ? 'Requires Act II, Chapter 2 and ' + currentHero.unlockCost + ' cogs.'
                          : '需解锁第二幕第二章，并消耗 ' + currentHero.unlockCost + ' 齿轮。')}
                    </p>
                  )}
                  <div class="mv-hero-quick-actions">
                    <button
                      type="button"
                      class={isHeroOwned ? 'mv-hero-quick-btn is-active' : 'mv-hero-quick-btn'}
                      aria-pressed={isHeroOwned}
                      disabled={fixedAvailability}
                      onClick={() => {
                        if (!fixedAvailability) handleToggleOwned(currentHero.id);
                      }}
                    >
                      {t(lang, fixedAvailability ? 'hero.freeHero' : (isHeroOwned ? 'hero.owned' : 'hero.markOwned'))}
                    </button>
                    <button
                      type="button"
                      class={isHeroN5 ? 'mv-hero-quick-btn is-n5 is-active' : 'mv-hero-quick-btn is-n5'}
                      aria-pressed={isHeroN5}
                      onClick={() => handleToggleN5(currentHero.id)}
                    >
                      {t(lang, isHeroN5 ? 'hero.n5Cleared' : 'hero.markN5')}
                    </button>
                  </div>
                </div>
              </section>

              <nav class="mv-section-tabs" aria-label={t(lang, 'section.navAria')}>
                {(
                  [
                    { key: 'routes', label: t(lang, 'section.routes') },
                    { key: 'gear', label: `${t(lang, 'section.gear')} (${heroGearEntries.length})` },
                    { key: 'antiques', label: `${t(lang, 'section.antiques')} (${heroAntiques.length})` },
                    { key: 'main', label: `${t(lang, 'section.mainSouvenirs')} (${mainSouvenirs.length})` },
                    { key: 'flex', label: `${t(lang, 'section.flexSouvenirs')} (${flexSouvenirs.length})` },
                  ] as ReadonlyArray<{ key: SectionKey; label: string }>
                ).map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    class={activeSection === tab.key ? 'mv-section-tab is-active' : 'mv-section-tab'}
                    aria-current={activeSection === tab.key ? 'true' : undefined}
                    onClick={() => handleJumpSection(tab.key)}
                  >
                    {isMobile ? (isEn
                      ? { routes: 'Builds', gear: 'Gear', antiques: 'Relics', main: 'Main', flex: 'Flex' }
                      : { routes: '流派', gear: '装备', antiques: '古董', main: '主池', flex: '扩展' })[tab.key] : tab.label}
                  </button>
                ))}
              </nav>

              <div id="mv-sec-routes">
                <BuildRoutePanel
                  key={`${currentHero.id}:${routeJumpNonce}`}
                  lang={lang}
                  hero={currentHero}
                  heroDetail={heroDetail ?? null}
                  catalog={catalog}
                  catalogFull={catalogFull}
                  state={state}
                  trackedRouteId={currentTrackedRouteId}
                  compact={isMobile}
                  previewRouteId={sessionRoutes[currentHero.id]}
                  onViewRoute={id => setSessionRoutes(prev => ({ ...prev, [currentHero.id]: id }))}
                  onOpenRecipe={target => { handleInspect(target); setDeskFlipped(true); }}
                  entities={entityLookup}
                  onTrackRoute={handleTrackRoute}
                  onInspect={handleInspect}
                  onStamp={handleStamp}
                  onOpenOverlay={() => {
                    ensureCatalogFull();
                    setDeskTarget(null);
                    setOverlayMode(true);
                  }}
                />
              </div>

              <section id="mv-sec-gear" class="mv-pool-section mv-gear-section" style={{ marginBottom: '20px' }}>
                <div class="mv-gear-section-head">
                  <h3
                    class="mv-pool-title"
                    style={{
                      margin: '0 0 4px',
                      fontSize: '14px',
                      color: 'var(--brass, #d4b16a)',
                      letterSpacing: '0.04em',
                    }}
                  >
                    {t(lang, 'gear.title', { core: coreGearCount, flex: flexGearCount })}
                  </h3>
                  <p style={{ margin: '0 0 10px', fontSize: '12px', color: 'var(--dust, #cebfa4)' }}>
                    {t(lang, 'gear.sub')}
                  </p>
                </div>
                {heroGearEntries.length === 0 ? (
                  <p style={{ fontSize: '12px', color: 'var(--dust, #cebfa4)' }}>
                    {t(lang, 'gear.empty')}
                  </p>
                ) : (
                  <div class="mv-hero-gear-grid">
                    {heroGearEntries.map(entry => (
                      <div
                        key={entry.id}
                        role="button"
                        tabIndex={0}
                        class={`mv-gear-card mv-gear-card--${entry.role}${entry.isAntique ? ' is-antique' : ''}`}
                        onClick={() => handleInspect({ kind: entry.inspectKind, id: entry.id })}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleInspect({ kind: entry.inspectKind, id: entry.id });
                          }
                        }}
                      >
                        <div class="mv-gear-card-head">
                          <span
                            class="mv-gear-card-art"
                            aria-hidden="true"
                            style={{
                              width: '44px',
                              height: '32px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              borderRadius: '4px',
                              border: '1px solid var(--brass-line, #4f3f28)',
                              flexShrink: 0,
                            }}
                          >
                            <FluidSprite rect={entry.sprite} sheets={catalog.sheets} />
                          </span>
                          <div
                            class="mv-gear-card-title"
                            style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '3px' }}
                          >
                            <strong>{entry.name}</strong>
                            <div
                              class="mv-gear-card-badges"
                              style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}
                            >
                              <span
                                class={`mv-gear-badge mv-gear-badge--${entry.role}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: '0 6px',
                                  minHeight: '18px',
                                  borderRadius: '3px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  lineHeight: 1.3,
                                  border: entry.role === 'core'
                                    ? '1px solid var(--brass, #d9a441)'
                                    : '1px solid var(--brass-line, #5b482e)',
                                  backgroundColor: entry.role === 'core'
                                    ? 'rgba(217, 164, 65, 0.16)'
                                    : 'rgba(255, 255, 255, 0.04)',
                                  color: entry.role === 'core'
                                    ? 'var(--brass-bright, #f3cd7a)'
                                    : 'var(--dust, #cebfa4)',
                                }}
                              >
                                {t(lang, entry.role === 'core' ? 'gear.core' : 'gear.flex')}
                              </span>
                              {entry.isAntique && (
                                <span
                                  class="mv-gear-badge mv-gear-badge--antique"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    padding: '0 6px',
                                    minHeight: '18px',
                                    borderRadius: '3px',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    lineHeight: 1.3,
                                    border: '1px solid var(--wax-lit, #d06552)',
                                    backgroundColor: 'rgba(176, 75, 58, 0.28)',
                                    color: 'var(--ivory, #f5ecda)',
                                  }}
                                >
                                  {t(lang, 'gear.antique')}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div class="mv-gear-card-meta">
                          {entry.cost !== undefined && entry.cost > 0 && (
                            <span class="mv-gear-cost">{t(lang, 'gear.cost', { cost: formatGold(entry.cost) })}</span>
                          )}
                        </div>
                        {entry.summary && (
                          <div class="mv-gear-card-summary">
                            <RichText
                              text={entry.summary}
                              lang={lang}
                              entities={entityLookup}
                              onInspect={handleInspect}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section id="mv-sec-antiques" class="mv-pool-section" style={{ marginBottom: '20px' }}>
                <h3
                  class="mv-pool-title"
                  style={{
                    margin: '0 0 10px',
                    fontSize: '14px',
                    color: 'var(--brass, #d4b16a)',
                    letterSpacing: '0.04em',
                  }}
                >
                  {isEn ? `Craftable Antiques (${heroAntiques.length})` : `可刷古董（${heroAntiques.length}）`}
                </h3>
                {heroAntiques.length === 0 ? (
                  <p style={{ fontSize: '12px', color: 'var(--dust, #a59882)' }}>
                    {cardFilter === 'recommended'
                      ? t(lang, 'filter.emptyAntiquesRecommended')
                      : (isEn
                        ? (cardFilter === 'missing' ? 'All antiques for this hero collected.' : 'No antiques for this hero.')
                        : (cardFilter === 'missing' ? '本英雄古董已全部收集。' : '本英雄暂无专属古董。'))}
                  </p>
                ) : (
                  <div class="mv-card-grid">
                    {heroAntiques.map(antique => (
                      <CardTile
                        key={antique.id}
                        kind="antique"
                        id={antique.id}
                        name={antique.name}
                        nameEn={antique.nameEn}
                        lang={lang}
                        sprite={antique.sprite}
                        sheets={catalog.sheets}
                        collected={antiqueSet.has(antique.id)}
                        evidenceSource={state.evidence.antique?.[antique.id]}
                        pinned={pinSet.has(antique.id)}
                        sampleLow={sampleLow}
                        totalCost={antique.totalCost}
                        scrollCost={antique.scrollCost}
                        heroCount={antique.heroes.length}
                        justStamped={Boolean(justStampedIds[antique.id])}
                        summary={cardMetaMap.antiqueSummary.get(antique.id)}
                        synergyCount={cardMetaMap.synergyCounts.get(`antique:${antique.id}`)}
                        entities={entityLookup}
                        onInspect={handleInspectCard}
                        onInspectEntity={handleInspect}
                        onStamp={handleStamp}
                        onTogglePin={handleTogglePin}
                      />
                    ))}
                  </div>
                )}
              </section>

              <section id="mv-sec-main" class="mv-pool-section" style={{ marginBottom: '20px' }}>
                <h3
                  class="mv-pool-title"
                  style={{
                    margin: '0 0 10px',
                    fontSize: '14px',
                    color: 'var(--brass, #d4b16a)',
                    letterSpacing: '0.04em',
                  }}
                >
                  {isEn ? `Main Pool Souvenirs (${mainSouvenirs.length})` : `主池纪念品（${mainSouvenirs.length}）`}
                </h3>
                {mainSouvenirs.length === 0 ? (
                  <p style={{ fontSize: '12px', color: 'var(--dust, #a59882)' }}>
                    {cardFilter === 'recommended'
                      ? t(lang, 'filter.emptySouvenirsRecommended')
                      : (isEn
                        ? (cardFilter === 'missing' ? 'All main pool souvenirs collected.' : 'No main pool souvenirs.')
                        : (cardFilter === 'missing' ? '主池纪念品已全部收集。' : '暂无主池纪念品。'))}
                  </p>
                ) : (
                  <div class="mv-card-grid">
                    {mainSouvenirs.map(souvenir => (
                      <CardTile
                        key={souvenir.id}
                        kind="souvenir"
                        id={souvenir.id}
                        name={souvenir.name}
                        nameEn={souvenir.nameEn}
                        lang={lang}
                        sprite={souvenir.sprite}
                        sheets={catalog.sheets}
                        collected={souvenirSet.has(souvenir.id)}
                        evidenceSource={state.evidence.souvenir?.[souvenir.id]}
                        pinned={pinSet.has(souvenir.id)}
                        sampleLow={sampleLow}
                        tier={souvenir.tier}
                        heroCount={souvenir.heroCount}
                        justStamped={Boolean(justStampedIds[souvenir.id])}
                        summary={cardMetaMap.souvenirSummary.get(souvenir.id)}
                        synergyCount={cardMetaMap.synergyCounts.get(`souvenir:${souvenir.id}`)}
                        entities={entityLookup}
                        onInspect={handleInspectCard}
                        onInspectEntity={handleInspect}
                        onStamp={handleStamp}
                        onTogglePin={handleTogglePin}
                      />
                    ))}
                  </div>
                )}
              </section>

              <section id="mv-sec-flex" class="mv-pool-section">
                <h3
                  class="mv-pool-title"
                  style={{
                    margin: '0 0 10px',
                    fontSize: '14px',
                    color: 'var(--dust, #b7aa92)',
                    letterSpacing: '0.04em',
                  }}
                >
                  {isEn ? `Flex Pool Souvenirs (${flexSouvenirs.length})` : `扩展池纪念品（${flexSouvenirs.length}）`}
                </h3>
                {flexSouvenirs.length === 0 ? (
                  <p style={{ fontSize: '12px', color: 'var(--dust, #a59882)' }}>
                    {cardFilter === 'recommended'
                      ? t(lang, 'filter.emptySouvenirsRecommended')
                      : (isEn
                        ? (cardFilter === 'missing' ? 'All flex pool souvenirs collected.' : 'No flex pool souvenirs.')
                        : (cardFilter === 'missing' ? '扩展池纪念品已全部收集。' : '暂无扩展池纪念品。'))}
                  </p>
                ) : (
                  <div class="mv-card-grid">
                    {flexSouvenirs.map(souvenir => (
                      <CardTile
                        key={souvenir.id}
                        kind="souvenir"
                        id={souvenir.id}
                        name={souvenir.name}
                        nameEn={souvenir.nameEn}
                        lang={lang}
                        sprite={souvenir.sprite}
                        sheets={catalog.sheets}
                        collected={souvenirSet.has(souvenir.id)}
                        evidenceSource={state.evidence.souvenir?.[souvenir.id]}
                        pinned={pinSet.has(souvenir.id)}
                        sampleLow={sampleLow}
                        tier={souvenir.tier}
                        heroCount={souvenir.heroCount}
                        justStamped={Boolean(justStampedIds[souvenir.id])}
                        summary={cardMetaMap.souvenirSummary.get(souvenir.id)}
                        synergyCount={cardMetaMap.synergyCounts.get(`souvenir:${souvenir.id}`)}
                        entities={entityLookup}
                        onInspect={handleInspectCard}
                        onInspectEntity={handleInspect}
                        onStamp={handleStamp}
                        onTogglePin={handleTogglePin}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      </div>

      <footer
        class="mv-footer"
        style={{
          padding: '12px 18px',
          borderTop: '1px solid var(--brass-line, #3a3021)',
          backgroundColor: 'var(--ebony, #120f0c)',
          color: 'var(--dust, #cebfa4)',
          fontSize: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        <div class="mv-source-strip" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <span>
            {t(lang, 'source.strip', {
              game: freshnessGameVersion,
              ver: catalog.meta.catalogVersion,
              date: freshnessDate,
            })}
          </span>
          {freshnessPill}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <span>
            {isEn
              ? 'Unofficial fan-made non-commercial tool. Game assets belong to Valve Corporation.'
              : '玩家自制非官方非商业工具，游戏素材与数值归 Valve Corporation 所有。'}
          </span>
          <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
            <span>{isEn ? 'App v' : '应用 v'}{appVersion}</span>
            <a style={{ color: 'var(--brass, #c9a45c)' }} href={creditsURL} download={localCredits ? 'midway-credits.txt' : undefined}
              target={localCredits ? undefined : '_blank'} rel="noopener noreferrer">{isEn ? 'Licenses' : '许可与署名'}</a>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              style={{
                border: '1px solid var(--brass-line, #4f3f28)',
                background: 'transparent',
                color: 'var(--brass, #c9a45c)',
                borderRadius: '4px',
                padding: '1px 7px',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              {isEn ? 'Shortcuts ?' : '快捷键 ?'}
            </button>
          </span>
        </div>
        <PrivacyDetails en={isEn} />
      </footer>

      {isMobile && (
        <nav class="mv-mobile-bar" aria-label={isEn ? 'Mobile navigation' : '移动端快捷导航'}>
          <button type="button" onClick={() => setMobileDrawerOpen(true)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="6" r="3.2"/><path d="M3.5 17c0-7.5 13-7.5 13 0"/></svg>
            {isEn ? 'Heroes' : '选英雄'}
          </button>
          <button type="button" onClick={() => { setDeskTarget(null); handleJumpSection('routes'); }}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 4h5l2 2 2-2h5v12h-5l-2 1-2-1H3zM10 6v11"/></svg>
            {isEn ? 'Builds' : '查出装'}
          </button>
          <button type="button" onClick={() => { setDeskTarget(null); setHeaderExpanded(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 4h14v13H3zM3 9h14M8 7h4M8 12h4"/></svg>
            {isEn ? 'Vault' : '收藏柜'}
          </button>
          <button type="button" onClick={() => handleOpenPoster('backup')}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3h11l3 3v11H3zM7 3v5h6V3M6 17v-6h8v6"/></svg>
            {isEn ? 'Backup' : '存档'}
          </button>
        </nav>
      )}
      </>}
      {undoToast}

      <AppraisalDesk
        guideNote={deskTarget && inspectionNote?.id===deskTarget.id && companion.view.tab!=='collection' ?
          ((isEn ? inspectionNote.en : inspectionNote.zh) || inspectionNote.zh) : undefined}
        target={deskTarget}
        currentHero={currentHero}
        lang={lang}
        catalog={catalog}
        catalogFull={catalogFull}
        state={state}
        flipped={deskFlipped}
        entities={entityLookup}
        onToggleFlip={() => setDeskFlipped(prev => !prev)}
        onClose={() => {setDeskTarget(null);setInspectionNote(null)}}
        onStamp={handleStamp}
        onSelectHero={heroId => {setDeskTarget(null);setInspectionNote(null);
          if(companion.view.tab==='collection') handleSelectHero(heroId);
          else companion.go({tab:'build',mode:'guide',stage:'early'},heroId);}}
        onInspectTarget={target=>{setInspectionNote(null);handleInspect(target)}}
        onJumpToRoute={handleJumpToRoute}
      />

      <SearchModal
        guideData={catalogFull} focusId={selectedHeroId}
        onGuide={item=>{
          setOverlayMode(false);
          companion.go({tab:'build',stage:item.stage,mode:'guide'},item.hero,item.route);
          if(item.slot){
            setInspectionNote({id:item.slot.id,zh:item.slot.note,en:item.slot.noteEn});
            handleInspect({kind:item.slot.kind==='antique'?'antique':'item',id:item.slot.id});
          }
        }}
        open={searchOpen}
        lang={lang}
        onClose={() => setSearchOpen(false)}
        searchIndex={searchIndex}
        catalog={catalog}
        onPick={handleSearchPick}
      />

      <ShortcutHelp open={helpOpen} lang={lang} onClose={() => setHelpOpen(false)} />

      <OpenDotaModal
        fullCatalog={catalogFull} focusHero={selectedHeroId}
        open={syncOpen}
        lang={lang}
        onClose={() => setSyncOpen(false)}
        catalog={catalog}
        itemIdMap={itemIdMap}
        state={state}
        recommendations={recommendations}
        temporary={storageMode === 'memory_only'}
        onCommitSync={handleCommitSync}
        onSelectHero={heroId=>{setDeskTarget(null);
          if(companion.view.tab==='collection') handleSelectHero(heroId);
          else companion.go({tab:'build',mode:'guide',stage:'early'},heroId)}}
      />

      <ScreenshotModal
        open={screenshotOpen}
        lang={lang}
        onClose={() => setScreenshotOpen(false)}
        catalog={catalog}
        templates={templates}
        state={state}
        temporary={storageMode === 'memory_only'}
        onCommitBatch={handleCommitScreenshotBatch}
        onUndoBatch={handleUndoBatch}
      />

      <PosterCompareModal
        open={posterOpen}
        lang={lang}
        initialTab={posterTab}
        onClose={() => setPosterOpen(false)}
        catalog={catalog}
        state={state}
        shareCode={shareCode}
        incomingFriendCode={incomingFriendCode}
        onSetNickname={handleSetNickname}
        onPreviewImport={handlePreviewImport}
        onCommitImport={handleCommitImport}
        onExportJson={handleExportJson}
        storageMode={storageMode}
        onRetryStorage={reloadSave}
        onSelectHero={heroId=>{setDeskTarget(null);
          if(companion.view.tab==='collection') handleSelectHero(heroId);
          else companion.go({tab:'build',mode:'guide',stage:'early'},heroId)}}
      />
      <DataFreshnessModal
        open={freshnessOpen}
        onClose={() => setFreshnessOpen(false)}
        lang={lang}
        catalog={catalog}
        manifest={sourceManifest}
      />
    </div>
  );
}
