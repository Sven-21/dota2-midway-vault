import { buildShareUrl, copyTextSafe } from '../core/share';
import { useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { pickList, pickName, pickText, t } from '../core/i18n';
import type {
  AntiqueLite,
  BuildRoute,
  BuildSlot,
  CatalogFull,
  CatalogLite,
  Lang,
  SaveState,
  SearchHit,
  SearchIndex,
  SouvenirLite,
} from '../types/schema';

import { chooseBuild } from '../core/guide';

export interface OverlayTableProps {
  lang?: Lang;
  trackedRouteId?: string | null;
  sessionRouteId?: string | null;
  onToggleLang?: () => void;
  catalog: CatalogLite;
  catalogFull: CatalogFull | null;
  state: SaveState;
  selectedHeroId: string;
  onSelectHero: (heroId: string) => void;
  onStamp: (kind: 'antique' | 'souvenir', id: string) => void;
  onExitOverlay: () => void;
  searchIndex: SearchIndex;
  shareCode: string;
}

const ROW_STYLE: JSX.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  height: '28px',
  lineHeight: '28px',
  padding: '0 6px',
  borderBottom: '1px solid var(--brass-line, #3a3021)',
  minWidth: 0,
  overflow: 'hidden',
  boxSizing: 'border-box',
  fontSize: '12px',
};

const ELLIPSIS_STYLE: JSX.CSSProperties = {
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const SECTION_HEADER_STYLE: JSX.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '6px',
  height: '28px',
  lineHeight: '28px',
  padding: '0 6px',
  backgroundColor: 'var(--ebony, #120f0c)',
  borderBottom: '1px solid var(--brass-line, #4f3f28)',
  color: 'var(--brass, #d4b16a)',
  fontSize: '12px',
  fontWeight: 700,
  boxSizing: 'border-box',
};

export function OverlayTable({
  lang = 'zh',
  trackedRouteId = null,
  sessionRouteId = null,
  onToggleLang,
  catalog,
  catalogFull,
  state,
  selectedHeroId,
  onSelectHero,
  onStamp,
  onExitOverlay,
  searchIndex,
  shareCode,
}: OverlayTableProps): JSX.Element {
  const [query, setQuery] = useState('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [copyKey, setCopyKey] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const activeCopyKey = `${selectedHeroId}:${shareCode}`;
  const effectiveCopyStatus = copyKey === activeCopyKey ? copyStatus : 'idle';

  const maps = useMemo(() => {
    const antiques = new Map<string, AntiqueLite>();
    const souvenirs = new Map<string, SouvenirLite>();
    for (const antique of catalog.antiques) antiques.set(antique.id, antique);
    for (const souvenir of catalog.souvenirs) souvenirs.set(souvenir.id, souvenir);
    return { antiques, souvenirs };
  }, [catalog]);

  const ownedAntiques = useMemo(() => new Set(state.antiques), [state.antiques]);
  const ownedSouvenirs = useMemo(() => new Set(state.souvenirs), [state.souvenirs]);

  const hero = useMemo(() => {
    return catalog.heroes.find(h => h.id === selectedHeroId) ?? catalog.heroes[0];
  }, [catalog.heroes, selectedHeroId]);

  const heroDetail = hero && catalogFull ? catalogFull.heroDetails[hero.id] : undefined;
  const sampleLow = hero ? hero.highRankGames < 30 : false;

  const activeRoute: BuildRoute | null = chooseBuild(heroDetail?.buildRoutes, sessionRouteId, trackedRouteId);

  const isTracked = Boolean(activeRoute && trackedRouteId === activeRoute.id);

  const trimmedQuery = query.trim();
  const quickHits = useMemo(() => {
    if (!trimmedQuery) return [] as SearchHit[];
    return searchIndex.search(trimmedQuery, 8);
  }, [trimmedQuery, searchIndex]);

  const heroAntiques = useMemo(() => {
    if (!hero) return [] as AntiqueLite[];
    const list: AntiqueLite[] = [];
    for (const id of hero.antiques) {
      const entry = maps.antiques.get(id);
      if (entry) list.push(entry);
    }
    // Put antiques prioritized by activeRoute at the top
    if (activeRoute) {
      const prio = new Set(activeRoute.stages.antiques.map(s => s.id));
      list.sort((a, b) => Number(prio.has(b.id)) - Number(prio.has(a.id)));
    }
    return list;
  }, [hero, maps.antiques, activeRoute]);

  const heroSouvenirStats = useMemo(() => {
    if (!hero) {
      return {
        missing: [] as Array<{ souvenir: SouvenirLite; pool: 'main' | 'flex' }>,
        collectedCount: 0,
        totalCount: 0,
      };
    }
    const seen = new Set<string>();
    const missing: Array<{ souvenir: SouvenirLite; pool: 'main' | 'flex' }> = [];
    let collectedCount = 0;
    let totalCount = 0;

    const pushGroup = (ids: string[], pool: 'main' | 'flex') => {
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const souvenir = maps.souvenirs.get(id);
        if (!souvenir) continue;
        totalCount += 1;
        if (ownedSouvenirs.has(id)) {
          collectedCount += 1;
        } else {
          missing.push({ souvenir, pool });
        }
      }
    };

    pushGroup(hero.mainSouvenirs, 'main');
    pushGroup(hero.flexSouvenirs, 'flex');
    return { missing, collectedCount, totalCount };
  }, [hero, maps.souvenirs, ownedSouvenirs]);

  const resolveItemName = (id: string, isAntique: boolean): string => {
    const ant = maps.antiques.get(id);
    if (isAntique && ant) return pickName(lang, ant);
    const regular = catalogFull?.items[id];
    if (regular) return pickName(lang, regular);
    if (ant) return pickName(lang, ant);
    const comp = catalogFull?.components[id];
    if (comp) return pickName(lang, comp);
    return id;
  };

  const resolveQuickPreview = (id: string, isAntique: boolean): { summary: string; recipe: string } => {
    if (isAntique || maps.antiques.has(id)) {
      const ad = catalogFull?.antiqueDetails[id];
      const summary = ad
        ? (pickText(lang, ad.summary, ad.summaryEn) || pickList(lang, ad.descBlocks, ad.descBlocksEn)[0] || ad.stats.slice(0, 3).join(' · '))
        : '';
      const branch = ad?.recipes[0];
      const recipeParts = branch
        ? [
            ...branch.components.map(cid => resolveItemName(cid, maps.antiques.has(cid))),
            ...(branch.scrollCost > 0 ? [`${t(lang, 'desk.scrollLabel')} ${branch.scrollCost}`] : []),
          ]
        : [];
      return { summary, recipe: recipeParts.join(' + ') };
    }
    const item = catalogFull?.items[id];
    const comp = catalogFull?.components[id];
    const summary = item
      ? (pickList(lang, item.descBlocks, item.descBlocksEn)[0] || item.stats.slice(0, 3).join(' · '))
      : '';
    const branch = item?.recipes?.[0];
    const recipeParts = branch
      ? [
          ...branch.components.map(cid => resolveItemName(cid, maps.antiques.has(cid))),
          ...(branch.scrollCost > 0 ? [`${t(lang, 'desk.scrollLabel')} ${branch.scrollCost}`] : []),
        ]
      : comp?.recipe
        ? comp.recipe.map(cid => resolveItemName(cid, maps.antiques.has(cid)))
        : [];
    return { summary, recipe: recipeParts.join(' + ') };
  };

  const toggleExpand = (key: string) => {
    setExpandedKey(prev => (prev === key ? null : key));
  };

  const handleQuickPick = (hit: SearchHit) => {
    if (hit.kind === 'hero') {
      onSelectHero(hit.id);
      setQuery('');
      return;
    }
    if (hit.kind === 'antique') {
      const entry = maps.antiques.get(hit.id);
      if (entry && entry.heroes.length > 0 && !entry.heroes.includes(hero?.id ?? '')) {
        onSelectHero(entry.heroes[0]);
      }
      setExpandedKey(`ant:${hit.id}`);
      setQuery('');
      return;
    }
    const souvenir = maps.souvenirs.get(hit.id);
    if (souvenir) {
      const targetHero = souvenir.mainHeroes[0] ?? souvenir.flexHeroes[0] ?? souvenir.exclusiveTo;
      if (targetHero && targetHero !== hero?.id) {
        onSelectHero(targetHero);
      }
    }
    setQuery('');
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafe(buildShareUrl(shareCode));
    setCopyKey(activeCopyKey);
    setCopyStatus(ok ? 'ok' : 'fail');
  };

  const coreItems = heroDetail ? heroDetail.coreItems.slice(0, 6) : [];
  const flexItems = heroDetail ? heroDetail.flexItems.slice(0, 4) : [];
  const combos = activeRoute
    ? activeRoute.bestCombos
    : heroDetail
      ? heroDetail.souvenirCombos
      : [];

  const renderSlotRow = (slot: BuildSlot, rowKey: string, labelText: string) => {
    const isAntique = slot.kind === 'antique' || maps.antiques.has(slot.id);
    const expanded = expandedKey === rowKey;
    const preview = expanded ? resolveQuickPreview(slot.id, isAntique) : null;
    const slotNote = pickText(lang, slot.note, slot.noteEn);
    return (
      <div key={rowKey} class="mv-overlay-item-wrap">
        <button
          type="button"
          class={isAntique ? 'mv-overlay-row mv-overlay-row-btn mv-overlay-item-core' : 'mv-overlay-row mv-overlay-row-btn'}
          aria-expanded={expanded}
          onClick={() => toggleExpand(rowKey)}
          style={{
            ...ROW_STYLE,
            width: '100%',
            border: 'none',
            borderBottom: '1px solid var(--brass-line, #3a3021)',
            backgroundColor: expanded ? 'var(--cabinet-raised, #2b2119)' : 'transparent',
            color: 'var(--ivory, #f0e6d2)',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <span
            style={{
              flex: '0 0 24px',
              color: isAntique ? 'var(--brass, #d4b16a)' : 'var(--dust, #a59882)',
              fontWeight: 700,
              fontSize: '10px',
            }}
          >
            {labelText}
          </span>
          <span style={ELLIPSIS_STYLE}>
            {resolveItemName(slot.id, isAntique)}
            {slotNote ? ` · ${slotNote}` : ''}
          </span>
          {isAntique && (
            <span
              style={{
                flex: '0 0 auto',
                padding: '0 4px',
                lineHeight: '16px',
                border: '1px solid var(--wax, #b04b3a)',
                color: 'var(--wax, #e07b69)',
                fontSize: '10px',
              }}
            >
              {t(lang, 'routes.antiqueBadge')}
            </span>
          )}
          <span aria-hidden="true" class="mv-slot-expand">{expanded ? '−' : '＋'}</span>
        </button>
        {expanded && preview && (
          <div class="mv-overlay-preview">
            {preview.summary && <p>{preview.summary}</p>}
            {preview.recipe && (
              <p class="mv-overlay-preview-recipe">
                <span>{t(lang, 'overlay.recipePrefix')}</span>{preview.recipe}
              </p>
            )}
            {!preview.summary && !preview.recipe && <p>{t(lang, 'overlay.noPreview')}</p>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      class="mv-overlay"
      style={{
        width: '100%',
        maxWidth: '100%',
        minHeight: '100vh',
        backgroundColor: 'var(--ebony, #120f0c)',
        color: 'var(--ivory, #f0e6d2)',
        fontSize: '12px',
        lineHeight: '20px',
        padding: '6px',
        boxSizing: 'border-box',
        overflowX: 'hidden',
      }}
    >
      {/* 1. 顶部快速切英雄 + 语言开关 + 复制带档链接 + 退出 */}
      <header
        class="mv-overlay-top"
        style={{
          border: '1px solid var(--brass-line, #4f3f28)',
          backgroundColor: 'var(--cabinet, #1b1713)',
          marginBottom: '6px',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div
          class="mv-overlay-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            padding: '4px',
            boxSizing: 'border-box',
            minWidth: 0,
          }}
        >
          <select
            class="mv-overlay-hero-select"
            aria-label={t(lang, 'overlay.heroAria')}
            value={hero?.id ?? ''}
            onChange={event => {
              const target = event.currentTarget as HTMLSelectElement;
              setExpandedKey(null);
              onSelectHero(target.value);
            }}
            style={{
              flex: '1 1 92px',
              minWidth: 0,
              height: '28px',
              padding: '0 4px',
              border: '1px solid var(--brass-line, #5b482e)',
              backgroundColor: 'var(--ebony, #120f0c)',
              color: 'var(--ivory, #f0e6d2)',
              fontSize: '12px',
              boxSizing: 'border-box',
            }}
          >
            {catalog.heroes.map(item => (
              <option key={item.id} value={item.id}>
                {pickName(lang, item)}
              </option>
            ))}
          </select>

          {onToggleLang && (
            <button
              type="button"
              class="mv-overlay-lang-btn"
              aria-label={t(lang, 'header.langToggle')}
              onClick={onToggleLang}
              style={{
                flex: '0 0 auto',
                height: '28px',
                lineHeight: '26px',
                padding: '0 7px',
                border: '1px solid var(--brass-line, #5b482e)',
                backgroundColor: 'var(--ebony, #120f0c)',
                color: 'var(--brass, #d4b16a)',
                fontSize: '11px',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              {lang === 'zh' ? '中/EN' : 'EN/中'}
            </button>
          )}

          <button
            type="button"
            class="mv-overlay-copy-btn"
            onClick={handleCopyLink}
            style={{
              flex: '0 0 auto',
              height: '28px',
              lineHeight: '26px',
              padding: '0 7px',
              border: '1px solid var(--brass-line, #5b482e)',
              backgroundColor: effectiveCopyStatus === 'ok'
                ? 'var(--verdigris, #2f5c52)'
                : 'var(--ebony, #120f0c)',
              color: effectiveCopyStatus === 'fail'
                ? 'var(--wax, #d86e5c)'
                : 'var(--brass, #d4b16a)',
              fontSize: '11px',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            {effectiveCopyStatus === 'ok'
              ? t(lang, 'overlay.copyOk')
              : effectiveCopyStatus === 'fail'
                ? t(lang, 'overlay.copyFail')
                : t(lang, 'overlay.copyLink')}
          </button>

          <button
            type="button"
            class="mv-overlay-exit-btn"
            onClick={onExitOverlay}
            style={{
              flex: '0 0 auto',
              height: '28px',
              lineHeight: '26px',
              padding: '0 7px',
              border: '1px solid var(--wax, #8e3b2e)',
              backgroundColor: 'var(--ebony, #120f0c)',
              color: 'var(--ivory, #f0e6d2)',
              fontSize: '11px',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            {t(lang, 'overlay.exit')}
          </button>
        </div>

        <div
          class="mv-overlay-search-row"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            padding: '0 4px 4px',
            boxSizing: 'border-box',
          }}
        >
          <input
            class="mv-overlay-search-input"
            type="search"
            value={query}
            placeholder={t(lang, 'overlay.searchPh')}
            aria-label={t(lang, 'overlay.searchAria')}
            autoComplete="off"
            spellcheck={false}
            onInput={event => {
              const target = event.currentTarget as HTMLInputElement;
              setQuery(target.value);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              height: '28px',
              padding: '0 6px',
              border: '1px solid var(--brass-line, #4f3f28)',
              backgroundColor: 'var(--ebony, #120f0c)',
              color: 'var(--ivory, #f0e6d2)',
              fontSize: '12px',
              boxSizing: 'border-box',
            }}
          />
          {query && (
            <button
              type="button"
              class="mv-overlay-clear-btn"
              onClick={() => setQuery('')}
              style={{
                flex: '0 0 auto',
                height: '28px',
                padding: '0 8px',
                border: '1px solid var(--brass-line, #4f3f28)',
                backgroundColor: 'var(--ebony, #120f0c)',
                color: 'var(--dust, #a59882)',
                fontSize: '11px',
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              {t(lang, 'overlay.clear')}
            </button>
          )}
        </div>

        {trimmedQuery && (
          <div
            class="mv-overlay-search-results"
            style={{
              borderTop: '1px solid var(--brass-line, #4f3f28)',
              backgroundColor: 'var(--ebony, #120f0c)',
            }}
          >
            {quickHits.length === 0 ? (
              <div class="mv-overlay-row" style={{ ...ROW_STYLE, color: 'var(--dust, #a59882)' }}>
                {t(lang, 'overlay.noHits')}
              </div>
            ) : (
              quickHits.map(hit => {
                const displayName = hit.kind === 'hero'
                  ? pickName(lang, catalog.heroes.find(h => h.id === hit.id) ?? { name: hit.name })
                  : hit.kind === 'antique'
                    ? pickName(lang, maps.antiques.get(hit.id) ?? { name: hit.name })
                    : pickName(lang, maps.souvenirs.get(hit.id) ?? { name: hit.name });
                return (
                  <button
                    key={`${hit.kind}:${hit.id}`}
                    type="button"
                    class="mv-overlay-search-hit"
                    onClick={() => handleQuickPick(hit)}
                    style={{
                      ...ROW_STYLE,
                      width: '100%',
                      border: 'none',
                      borderBottom: '1px solid var(--brass-line, #3a3021)',
                      backgroundColor: 'var(--ebony, #120f0c)',
                      color: 'var(--ivory, #f0e6d2)',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ color: 'var(--brass, #d4b16a)', flexShrink: 0, width: '32px' }}>
                      {hit.kind === 'hero'
                        ? t(lang, 'overlay.kindHero')
                        : hit.kind === 'antique'
                          ? t(lang, 'overlay.kindAntique')
                          : t(lang, 'overlay.kindSouvenir')}
                    </span>
                    <span style={ELLIPSIS_STYLE}>{displayName}</span>
                    <span style={{ color: 'var(--dust, #a59882)', flexShrink: 0, fontSize: '11px' }}>
                      {hit.matchReason}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </header>

      {/* 2. 追踪流派三阶段出装（无流派数据时降级为 6 核心 + 4 备选） */}
      <section
        class="mv-overlay-section mv-overlay-build"
        style={{
          border: '1px solid var(--brass-line, #4f3f28)',
          backgroundColor: 'var(--cabinet, #1b1713)',
          marginBottom: '6px',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div class="mv-overlay-section-head" style={SECTION_HEADER_STYLE}>
          <span style={ELLIPSIS_STYLE}>
            {activeRoute ? pickName(lang, activeRoute) : t(lang, 'overlay.buildHead')}
            {isTracked && <em class="mv-overlay-tracked-badge">{t(lang, 'overlay.trackedTag')}</em>}
          </span>
          <span
            style={{
              flexShrink: 0,
              fontWeight: 400,
              fontSize: '11px',
              color: sampleLow ? 'var(--wax, #d86e5c)' : 'var(--dust, #a59882)',
              whiteSpace: 'nowrap',
            }}
          >
            {hero ? `${t(lang, 'overlay.sampleLabel', { count: hero.highRankGames })}${sampleLow ? ` · ${t(lang, 'card.sampleLow')}` : ''}` : ''}
          </span>
        </div>

        {!catalogFull ? (
          <div class="mv-overlay-row" style={{ ...ROW_STYLE, color: 'var(--dust, #a59882)' }}>
            {t(lang, 'overlay.loadingBuild')}
          </div>
        ) : activeRoute ? (
          <>
            {activeRoute.stages.early.length > 0 && (
              <>
                <div class="mv-overlay-stage-bar">{t(lang, 'overlay.stageEarly')}</div>
                {activeRoute.stages.early.map((slot, idx) => renderSlotRow(slot, `e:${slot.id}:${idx}`, `E${idx + 1}`))}
              </>
            )}
            {activeRoute.stages.antiques.length > 0 && (
              <>
                <div class="mv-overlay-stage-bar is-antique">{t(lang, 'overlay.stageAntiques')}</div>
                {activeRoute.stages.antiques.map((slot, idx) => renderSlotRow(slot, `a:${slot.id}:${idx}`, `A${idx + 1}`))}
              </>
            )}
            {activeRoute.stages.late.length > 0 && (
              <>
                <div class="mv-overlay-stage-bar">{t(lang, 'overlay.stageLate')}</div>
                {activeRoute.stages.late.map((slot, idx) => renderSlotRow(slot, `l:${slot.id}:${idx}`, `L${idx + 1}`))}
              </>
            )}
          </>
        ) : coreItems.length === 0 && flexItems.length === 0 ? (
          <div class="mv-overlay-row" style={{ ...ROW_STYLE, color: 'var(--dust, #a59882)' }}>
            {t(lang, 'overlay.noBuild')}
          </div>
        ) : (
          <>
            {coreItems.map((item, idx) => renderSlotRow(
              { id: item.id, kind: item.isAntique ? 'antique' : 'item' },
              `c:${item.id}:${idx}`,
              `C${idx + 1}`,
            ))}
            {flexItems.map((item, idx) => renderSlotRow(
              { id: item.id, kind: item.isAntique ? 'antique' : 'item' },
              `f:${item.id}:${idx}`,
              `F${idx + 1}`,
            ))}
          </>
        )}
      </section>

      {/* 3. 本英雄古董卷轴红标清单 */}
      <section
        class="mv-overlay-section mv-overlay-antiques"
        style={{
          border: '1px solid var(--brass-line, #4f3f28)',
          backgroundColor: 'var(--cabinet, #1b1713)',
          marginBottom: '6px',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div class="mv-overlay-section-head" style={SECTION_HEADER_STYLE}>
          <span>{t(lang, 'overlay.antiqueHead')}</span>
          <span style={{ fontWeight: 400, fontSize: '11px', color: 'var(--dust, #a59882)' }}>
            {heroAntiques.filter(a => ownedAntiques.has(a.id)).length} / {heroAntiques.length}
          </span>
        </div>
        {heroAntiques.length === 0 ? (
          <div class="mv-overlay-row" style={{ ...ROW_STYLE, color: 'var(--dust, #a59882)' }}>
            {t(lang, 'overlay.noAntiques')}
          </div>
        ) : (
          heroAntiques.map(antique => {
            const collected = ownedAntiques.has(antique.id);
            const antName = pickName(lang, antique);
            const rowKey = `ant:${antique.id}`;
            const expanded = expandedKey === rowKey;
            const preview = expanded ? resolveQuickPreview(antique.id, true) : null;
            return (
              <div key={antique.id} class="mv-overlay-item-wrap">
                <div
                  class={collected ? 'mv-overlay-row mv-overlay-antique-owned' : 'mv-overlay-row mv-overlay-antique'}
                  style={{
                    ...ROW_STYLE,
                    backgroundColor: expanded ? 'var(--cabinet-raised, #2b2119)' : undefined,
                  }}
                >
                  <button
                    type="button"
                    class="mv-overlay-check-btn"
                    aria-label={collected ? `${t(lang, 'header.collected')} ${antName}` : `${t(lang, 'card.stampTitle')} ${antName}`}
                    aria-pressed={collected}
                    onClick={() => onStamp('antique', antique.id)}
                    style={{
                      flex: '0 0 18px',
                      width: '18px',
                      height: '18px',
                      lineHeight: '16px',
                      padding: 0,
                      textAlign: 'center',
                      border: collected
                        ? '1px solid var(--verdigris, #4d9a84)'
                        : '1px solid var(--brass-line, #5b482e)',
                      backgroundColor: collected
                        ? 'var(--verdigris, #2f5c52)'
                        : 'var(--ebony, #120f0c)',
                      color: 'var(--ivory, #f0e6d2)',
                      fontSize: '11px',
                      cursor: 'pointer',
                    }}
                  >
                    {collected ? '✓' : ''}
                  </button>
                  <button
                    type="button"
                    class="mv-overlay-name-btn"
                    aria-expanded={expanded}
                    onClick={() => toggleExpand(rowKey)}
                    style={{
                      ...ELLIPSIS_STYLE,
                      padding: 0,
                      border: 0,
                      background: 'none',
                      color: collected ? 'var(--dust, #a59882)' : 'var(--ivory, #f0e6d2)',
                      textAlign: 'left',
                      cursor: 'pointer',
                      height: '100%',
                    }}
                  >
                    {antName}
                  </button>
                  <span
                    style={{
                      flex: '0 0 auto',
                      padding: '0 4px',
                      lineHeight: '18px',
                      border: antique.scrollCost === 0
                        ? '1px solid var(--brass-line, #4f3f28)'
                        : '1px solid var(--wax, #b04b3a)',
                      backgroundColor: antique.scrollCost === 0
                        ? 'var(--ebony, #120f0c)'
                        : 'var(--ebony, #23110e)',
                      color: antique.scrollCost === 0
                        ? 'var(--dust, #a59882)'
                        : 'var(--wax, #ee7c68)',
                      fontSize: '11px',
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {antique.scrollCost === 0
                      ? t(lang, 'overlay.freeScroll')
                      : t(lang, 'overlay.scrollShort', { cost: antique.scrollCost })}
                  </span>
                  <span
                    style={{
                      flex: '0 0 auto',
                      color: 'var(--brass, #d4b16a)',
                      fontSize: '11px',
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t(lang, 'overlay.totalShort', { cost: antique.totalCost })}
                  </span>
                </div>
                {expanded && preview && (
                  <div class="mv-overlay-preview">
                    {preview.summary && <p>{preview.summary}</p>}
                    {preview.recipe && (
                      <p class="mv-overlay-preview-recipe">
                        <span>{t(lang, 'overlay.recipePrefix')}</span>{preview.recipe}
                      </p>
                    )}
                    {!preview.summary && !preview.recipe && <p>{t(lang, 'overlay.noPreview')}</p>}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* 4. 本英雄未收集纪念品原地勾选 */}
      <section
        class="mv-overlay-section mv-overlay-souvenirs"
        style={{
          border: '1px solid var(--brass-line, #4f3f28)',
          backgroundColor: 'var(--cabinet, #1b1713)',
          marginBottom: '6px',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div class="mv-overlay-section-head" style={SECTION_HEADER_STYLE}>
          <span>{t(lang, 'overlay.souvenirHead')}</span>
          <span style={{ fontWeight: 400, fontSize: '11px', color: 'var(--dust, #a59882)' }}>
            {t(lang, 'overlay.collectedRatio', { done: heroSouvenirStats.collectedCount, total: heroSouvenirStats.totalCount })}
          </span>
        </div>
        {heroSouvenirStats.missing.length === 0 ? (
          <div
            class="mv-overlay-row"
            style={{ ...ROW_STYLE, color: 'var(--verdigris, #7cbda9)' }}
          >
            {t(lang, 'overlay.allSouvenirsDone')}
          </div>
        ) : (
          heroSouvenirStats.missing.map(({ souvenir, pool }) => (
            <button
              key={souvenir.id}
              type="button"
              class="mv-overlay-row mv-overlay-souvenir-btn"
              onClick={() => onStamp('souvenir', souvenir.id)}
              style={{
                ...ROW_STYLE,
                width: '100%',
                border: 'none',
                borderBottom: '1px solid var(--brass-line, #3a3021)',
                backgroundColor: 'var(--cabinet, #1b1713)',
                color: 'var(--ivory, #f0e6d2)',
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  flex: '0 0 14px',
                  width: '14px',
                  height: '14px',
                  border: '1px solid var(--brass, #c9a45c)',
                  backgroundColor: 'var(--ebony, #120f0c)',
                  display: 'inline-block',
                  boxSizing: 'border-box',
                }}
              />
              <span style={{ flex: '0 0 16px', color: 'var(--dust, #a59882)', fontSize: '10px' }}>
                {pool === 'main' ? t(lang, 'overlay.poolMain') : t(lang, 'overlay.poolFlex')}
              </span>
              <span style={ELLIPSIS_STYLE}>{pickName(lang, souvenir)}</span>
              {souvenir.tier && (
                <span
                  style={{
                    flex: '0 0 auto',
                    padding: '0 4px',
                    lineHeight: '18px',
                    border: souvenir.tier === 'trap'
                      ? '1px solid var(--wax, #b04b3a)'
                      : '1px solid var(--brass-line, #5b482e)',
                    color: souvenir.tier === 'trap'
                      ? 'var(--wax, #ee7c68)'
                      : 'var(--brass, #d4b16a)',
                    fontSize: '10px',
                  }}
                >
                  {souvenir.tier === 'trap' ? t(lang, 'card.trap') : souvenir.tier}
                </span>
              )}
            </button>
          ))
        )}
      </section>

      {/* 5. 推荐双纪念品组合 */}
      <section
        class="mv-overlay-section mv-overlay-combos"
        style={{
          border: '1px solid var(--brass-line, #4f3f28)',
          backgroundColor: 'var(--cabinet, #1b1713)',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div class="mv-overlay-section-head" style={SECTION_HEADER_STYLE}>
          <span>{t(lang, 'overlay.combosHead')}</span>
          <span style={{ fontWeight: 400, fontSize: '11px', color: 'var(--dust, #a59882)' }}>
            {t(lang, 'overlay.combosCount', { count: combos.length })}
          </span>
        </div>
        {!catalogFull ? (
          <div class="mv-overlay-row" style={{ ...ROW_STYLE, color: 'var(--dust, #a59882)' }}>
            {t(lang, 'overlay.loadingCombos')}
          </div>
        ) : combos.length === 0 ? (
          <div class="mv-overlay-row" style={{ ...ROW_STYLE, color: 'var(--dust, #a59882)' }}>
            {t(lang, 'overlay.noCombos')}
          </div>
        ) : (
          combos.map((combo, idx) => {
            const firstEntry = maps.souvenirs.get(combo.pair[0]);
            const secondEntry = maps.souvenirs.get(combo.pair[1]);
            const first = firstEntry ? pickName(lang, firstEntry) : combo.pair[0];
            const second = secondEntry ? pickName(lang, secondEntry) : combo.pair[1];
            const note = pickText(lang, combo.note, combo.noteEn);
            return (
              <div
                key={`${combo.pair[0]}-${combo.pair[1]}-${idx}`}
                class="mv-overlay-row mv-overlay-combo"
                style={ROW_STYLE}
              >
                <span style={ELLIPSIS_STYLE}>
                  {first} + {second}
                  {note ? ` · ${note}` : ''}
                </span>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
