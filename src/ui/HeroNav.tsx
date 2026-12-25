import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { pickName, t } from '../core/i18n';
import type { CatalogLite, HeroLite, HeroRecommendation, Lang, SaveState } from '../types/schema';
import { FluidSprite } from './CardTile';

export interface HeroNavProps {
  heroes: HeroLite[];
  sheets: CatalogLite['sheets'];
  state: SaveState;
  selectedHeroId: string;
  lang?: Lang;
  onSelectHero: (heroId: string) => void;
  onToggleOwned: (heroId: string) => void;
  onToggleN5: (heroId: string) => void;
  recommendations: HeroRecommendation[];
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onQuickFilter?: (query: string) => void;
}

/** 点头像时做什么：默认选英雄；切到标记模式后，一次点击即改一位英雄。 */
type TapMode = 'select' | 'owned' | 'n5';
type AttrFilter = 'any' | HeroLite['attr'];

const ATTR_FILTERS: ReadonlyArray<{ attr: AttrFilter; labelKey: string }> = [
  { attr: 'any', labelKey: 'nav.attrAllShort' },
  { attr: 'str', labelKey: 'nav.attrStr' },
  { attr: 'agi', labelKey: 'nav.attrAgi' },
  { attr: 'int', labelKey: 'nav.attrInt' },
  { attr: 'all', labelKey: 'nav.attrUni' },
];

const TAP_MODES: ReadonlyArray<{ mode: TapMode; zh: string; en: string }> = [
  { mode: 'select', zh: '选英雄', en: 'Select' },
  { mode: 'owned', zh: '标拥有', en: 'Owned' },
  { mode: 'n5', zh: '标 N5', en: 'N5' },
];

const QUICK_FILTERS: ReadonlyArray<{ query: string; zh: string; en: string }> = [
  { query: '治疗', zh: '治疗', en: 'Heal' },
  { query: '灼烧', zh: '灼烧', en: 'Burn' },
  { query: '减速', zh: '减速', en: 'Slow' },
  { query: '暴击', zh: '暴击', en: 'Crit' },
];

const UNLOCK_LABEL_ZH: Record<HeroLite['unlock'], string> = {
  free: '免费英雄',
  cogs: '齿轮解锁',
  story: '剧情解锁',
};

const UNLOCK_LABEL_EN: Record<HeroLite['unlock'], string> = {
  free: 'Free Hero',
  cogs: 'Cog Unlock',
  story: 'Story Unlock',
};

function recommendationGaps(rec: HeroRecommendation, lang: Lang): string {
  const isEn = lang === 'en';
  const gaps: string[] = [];
  if (rec.missingSouvenirs.length) {
    gaps.push(isEn ? `${rec.missingSouvenirs.length} souv` : `缺纪念品 ${rec.missingSouvenirs.length}`);
  }
  if (rec.uncraftedAntiques.length) {
    gaps.push(isEn ? `${rec.uncraftedAntiques.length} ant` : `古董 ${rec.uncraftedAntiques.length}`);
  }
  if (rec.needsN5) {
    gaps.push(isEn ? 'No N5' : '未过 N5');
  }
  return gaps.join(' · ') || (isEn ? 'All cleared' : '目标已清空');
}

function formatRecReason(rec: HeroRecommendation, lang: Lang): string {
  if (lang !== 'en') return rec.reason;
  const parts: string[] = [];
  if (rec.needsN5) parts.push('Needs N5 clear (+2)');
  if (rec.missingSouvenirs.length) parts.push(`${rec.missingSouvenirs.length} missing main souvenirs`);
  if (rec.uncraftedAntiques.length) parts.push(`${rec.uncraftedAntiques.length} uncrafted antiques`);
  return parts.join('; ') || 'All scored goals covered';
}

export function HeroNav({
  heroes,
  sheets,
  state,
  selectedHeroId,
  lang = 'zh',
  onSelectHero,
  onToggleOwned,
  onToggleN5,
  recommendations,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onQuickFilter,
}: HeroNavProps): JSX.Element {
  const isEn = lang === 'en';
  const [tapMode, setTapMode] = useState<TapMode>('select');
  const [attrFilter, setAttrFilter] = useState<AttrFilter>('any');
  const drawerRef = useRef<HTMLDivElement | null>(null);

  const owned = useMemo(() => {
    const ids = new Set(state.ownedHeroes);
    for (const hero of heroes) if (hero.unlock === 'free') ids.add(hero.id);
    return ids;
  }, [heroes, state.ownedHeroes]);
  const n5 = useMemo(() => new Set(state.n5Heroes), [state.n5Heroes]);
  const cleared = useMemo(() => new Set(state.clearedHeroes), [state.clearedHeroes]);

  const selected = heroes.find(hero => hero.id === selectedHeroId) ?? heroes[0];
  const visibleHeroes = useMemo(
    () => (attrFilter === 'any' ? heroes : heroes.filter(hero => hero.attr === attrFilter)),
    [heroes, attrFilter],
  );
  const topThree = recommendations.slice(0, 3);
  const ownedCount = heroes.filter(hero => owned.has(hero.id)).length;
  const n5Count = heroes.filter(hero => n5.has(hero.id)).length;

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    drawerRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [mobileDrawerOpen]);

  const pickHero = (heroId: string, inDrawer: boolean) => {
    onSelectHero(heroId);
    if (inDrawer) onCloseMobileDrawer();
  };

  const tapHero = (hero: HeroLite, inDrawer: boolean) => {
    if (tapMode === 'owned') {
      if (hero.unlock !== 'free') onToggleOwned(hero.id);
      return;
    }
    if (tapMode === 'n5') {
      onToggleN5(hero.id);
      return;
    }
    pickHero(hero.id, inDrawer);
  };

  const renderModes = () => (
    <div class="mv-hero-modes" role="group" aria-label={isEn ? 'Avatar tap action' : '点头像时'}>
      {TAP_MODES.map(({ mode, zh, en }) => (
        <button key={mode} type="button" aria-pressed={tapMode === mode} onClick={() => setTapMode(mode)}>
          {isEn ? en : zh}
        </button>
      ))}
    </div>
  );

  const renderAttrPills = () => (
    <div class="mv-attr-pills" role="group" aria-label={t(lang, 'nav.attrFilterAria')}>
      {ATTR_FILTERS.map(({ attr, labelKey }) => {
        const active = attrFilter === attr;
        const count = attr === 'any' ? heroes.length : heroes.filter(hero => hero.attr === attr).length;
        return (
          <button
            key={attr}
            type="button"
            class={active ? 'mv-attr-pill is-active' : 'mv-attr-pill'}
            aria-pressed={active}
            title={`${t(lang, labelKey)} (${count})`}
            onClick={() => setAttrFilter(attr)}
          >
            {t(lang, labelKey)}
          </button>
        );
      })}
    </div>
  );

  const renderGrid = (inDrawer: boolean) => (
    <div class={`mv-hero-grid mv-hero-grid--${tapMode}`}>
      {visibleHeroes.map(hero => {
        const displayName = pickName(lang, hero);
        const isOwned = owned.has(hero.id);
        const isN5 = n5.has(hero.id);
        const isCleared = cleared.has(hero.id);
        const isFixed = tapMode === 'owned' && hero.unlock === 'free';
        const classes = ['mv-hero-cell', isOwned ? 'is-owned' : 'is-locked'];
        if (hero.id === selected?.id) classes.push('is-selected');
        const status = [
          isEn ? (isOwned ? 'Owned' : 'Locked') : (isOwned ? '已拥有' : '未拥有'),
          isN5 ? (isEn ? 'N5 cleared' : '已过 N5') : isCleared ? (isEn ? 'Cleared' : '已通关') : '',
        ].filter(Boolean).join(isEn ? ', ' : '，');
        return (
          <button
            key={hero.id}
            type="button"
            class={classes.join(' ')}
            aria-label={`${displayName}${isEn ? ', ' : '，'}${status}`}
            aria-current={tapMode === 'select' && hero.id === selected?.id ? 'true' : undefined}
            aria-pressed={tapMode === 'select' ? undefined : tapMode === 'owned' ? isOwned : isN5}
            aria-disabled={isFixed || undefined}
            title={isFixed
              ? (isEn ? `${displayName}: Free hero (owned by default)` : `${displayName}：免费英雄，默认拥有`)
              : `${displayName} · ${status}`}
            onClick={() => tapHero(hero, inDrawer)}
          >
            <span class="mv-hero-face"><FluidSprite rect={hero.sprite} sheets={sheets} /></span>
            {isN5
              ? <span class="mv-hero-mark mv-hero-mark--n5" aria-hidden="true">N5</span>
              : isCleared && <span class="mv-hero-mark mv-hero-mark--cleared" aria-hidden="true">{isEn ? 'C' : '通'}</span>}
            {inDrawer && <span class="mv-hero-cell-name">{displayName}</span>}
          </button>
        );
      })}
      <div class="mv-hero-tally">
        <span>{isEn ? 'Own' : '拥有'} <b>{ownedCount}</b></span>
        <span>N5 <b>{n5Count}</b></span>
        {inDrawer && <span>{isEn ? `Total ${heroes.length}` : <>共 <b>{heroes.length}</b> 位</>}</span>}
      </div>
    </div>
  );

  const renderSelected = () => {
    if (!selected) return null;
    const displayName = pickName(lang, selected);
    const isFree = selected.unlock === 'free';
    const isOwned = owned.has(selected.id);
    const isN5 = n5.has(selected.id);
    const unlockLabel = isEn ? UNLOCK_LABEL_EN[selected.unlock] : UNLOCK_LABEL_ZH[selected.unlock];
    return (
      <section class="mv-hero-plate" aria-label={isEn ? `Current hero ${displayName}` : `当前英雄 ${displayName}`}>
        <div class="mv-hero-plate-id">
          <strong>{displayName}</strong>
          <small>{unlockLabel}</small>
        </div>
        <div class="mv-hero-plate-toggles">
          <button
            type="button"
            class="mv-hero-toggle mv-hero-toggle--owned"
            aria-pressed={isOwned}
            disabled={isFree}
            onClick={() => onToggleOwned(selected.id)}
          >
            {isEn ? (isOwned ? 'Owned' : 'Mark Owned') : (isOwned ? '已拥有' : '标为拥有')}
          </button>
          <button
            type="button"
            class="mv-hero-toggle mv-hero-toggle--n5"
            aria-pressed={isN5}
            onClick={() => onToggleN5(selected.id)}
          >
            {isEn ? (isN5 ? 'N5 Done' : 'Mark N5') : (isN5 ? 'N5 已过' : '标 N5 通关')}
          </button>
        </div>
      </section>
    );
  };

  const renderTopThree = (inDrawer: boolean) => topThree.length > 0 && (
    <section class="mv-hero-recs">
      <h2>{isEn ? 'Best Next' : '下局最赚'}</h2>
      <ol>
        {topThree.map(rec => (
          <li key={rec.heroId}>
            <button
              type="button"
              class={rec.heroId === selected?.id ? 'mv-hero-rec is-selected' : 'mv-hero-rec'}
              title={formatRecReason(rec, lang)}
              onClick={() => pickHero(rec.heroId, inDrawer)}
            >
              <span class="mv-hero-rec-face"><FluidSprite rect={rec.hero.sprite} sheets={sheets} /></span>
              <span class="mv-hero-rec-text">
                <strong>{pickName(lang, rec.hero)}</strong>
                <small>{recommendationGaps(rec, lang)}</small>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );

  return (
    <>
      <aside class="mv-heronav" aria-label={isEn ? 'Hero navigation' : '英雄导航'}>
        {renderModes()}
        {renderAttrPills()}
        {renderGrid(false)}
        {renderSelected()}
        {renderTopThree(false)}
        {onQuickFilter && (
          <div class="mv-hero-filters" role="group" aria-label={isEn ? 'Filter souvenirs by effect' : '按效果查找纪念品'}>
            {QUICK_FILTERS.map(({ query, zh, en }) => (
              <button
                key={query}
                type="button"
                title={isEn ? `Filter items with "${en}"` : `查找效果含「${zh}」的藏品`}
                onClick={() => onQuickFilter(query)}
              >
                {isEn ? en : zh}
              </button>
            ))}
          </div>
        )}
      </aside>

      {mobileDrawerOpen && (
        <div
          class="mv-herodrawer-scrim"
          role="presentation"
          onClick={event => {
            if (event.target === event.currentTarget) onCloseMobileDrawer();
          }}
        >
          <div
            ref={drawerRef}
            class="mv-herodrawer"
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Choose hero' : '选择英雄'}
            tabIndex={-1}
            onKeyDown={event => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              onCloseMobileDrawer();
            }}
          >
            <div class="mv-herodrawer-head">
              {renderModes()}
              <button
                type="button"
                class="mv-herodrawer-close"
                aria-label={isEn ? 'Close hero drawer' : '关闭英雄抽屉'}
                onClick={onCloseMobileDrawer}
              >
                ×
              </button>
            </div>
            {renderTopThree(true)}
            {renderAttrPills()}
            {renderGrid(true)}
            {renderSelected()}
          </div>
        </div>
      )}
    </>
  );
}
