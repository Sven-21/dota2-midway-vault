import {guideHits,type GuideResult} from '../companion/guideSearch';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { getSpriteStyle } from '../core/catalog';
import { pickName } from '../core/i18n';
import type {
  AntiqueLite,
  CatalogLite,
  HeroLite,
  Lang,
  SearchHit as LegacyHit,
  SearchIndex,
  SouvenirLite,
} from '../types/schema';

type SearchHit=LegacyHit|GuideResult;
export interface SearchModalProps {
  guideData?: import('../types/schema').CatalogFull|null;
  focusId?:string;
  onGuide?:(hit:GuideResult)=>void;
  open: boolean;
  lang?: Lang;
  onClose: () => void;
  searchIndex: SearchIndex;
  catalog: CatalogLite;
  onPick: (hit: LegacyHit) => void;
  initialQuery?: string;
}

interface SearchGroup {
  kind: SearchHit['kind'];
  label: string;
  hits: SearchHit[];
}

const SLANG_HINTS_ZH = ['sf', '火女', '冰女', '暴击', '分裂'] as const;
const SLANG_HINTS_EN = ['sf', 'lina', 'cm', 'crit', 'split'] as const;

const GROUP_META_ZH: ReadonlyArray<{ kind: SearchHit['kind']; label: string }> = [
  { kind: 'hero', label: '英雄' },
  { kind: 'antique', label: '古董' },
  { kind: 'souvenir', label: '纪念品' }, {kind:'guide',label:'流派与装备 · 最多 24 条'},
];

const GROUP_META_EN: ReadonlyArray<{ kind: SearchHit['kind']; label: string }> = [
  { kind: 'hero', label: 'Heroes' },
  { kind: 'antique', label: 'Antiques' },
  { kind: 'souvenir', label: 'Souvenirs' }, {kind:'guide',label:'Builds and gear · up to 24'},
];

function formatMatchReason(reason: string, lang: Lang): string {
  if (lang === 'en') {
    if (reason === '中文名' || reason === '英文名') return 'Name';
    if (reason === '图鉴编号') return 'ID';
    if (reason === '拼音') return 'Pinyin';
    if (reason.startsWith('别名：')) return `Alias: ${reason.slice(3)}`;
    if (reason.startsWith('效果词：')) return `Tag: ${reason.slice(4)}`;
    if (reason === '效果描述') return 'Effect';
    return reason;
  }
  if (reason.startsWith('别名：')) {
    return `黑话命中: ${reason.slice(3)}`;
  }
  if (reason.startsWith('效果词：')) {
    return `效果含: ${reason.slice(4)}`;
  }
  if (reason === '效果描述') {
    return '效果含词';
  }
  return reason;
}

function isImeEvent(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

export function SearchModal({ guideData,focusId,onGuide,
  open,
  lang = 'zh',
  onClose,
  searchIndex,
  catalog,
  onPick,
  initialQuery,
}: SearchModalProps): JSX.Element | null {
  const isEn = lang === 'en';
  const groupMeta = isEn ? GROUP_META_EN : GROUP_META_ZH;
  const slangHints = isEn ? SLANG_HINTS_EN : SLANG_HINTS_ZH;
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const lookup = useMemo(() => {
    const heroes = new Map<string, HeroLite>();
    const antiques = new Map<string, AntiqueLite>();
    const souvenirs = new Map<string, SouvenirLite>();
    for (const hero of catalog.heroes) heroes.set(hero.id, hero);
    for (const antique of catalog.antiques) antiques.set(antique.id, antique);
    for (const souvenir of catalog.souvenirs) souvenirs.set(souvenir.id, souvenir);
    return { heroes, antiques, souvenirs };
  }, [catalog]);

  useLayoutEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setQuery(initialQuery ?? '');
    setActiveIndex(0);
    inputRef.current?.focus();
    return () => {
      const prev = prevFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus();
      }
      prevFocusRef.current = null;
    };
  }, [open, initialQuery]);

  const trimmed = query.trim();

  const { groups, flatHits } = useMemo(() => {
    if (!open || !trimmed) {
      return { groups: [] as SearchGroup[], flatHits: [] as SearchHit[] };
    }
    const rawHits:SearchHit[] = [...searchIndex.search(trimmed, 36),...guideHits(trimmed,catalog,guideData,focusId,isEn)];
    const bucket = new Map<SearchHit['kind'], SearchHit[]>();
    for (const meta of groupMeta) bucket.set(meta.kind, []);
    for (const hit of rawHits) {
      bucket.get(hit.kind)?.push(hit);
    }
    const orderedGroups: SearchGroup[] = [];
    const orderedHits: SearchHit[] = [];
    for (const meta of groupMeta) {
      const hits = bucket.get(meta.kind) ?? [];
      if (hits.length > 0) {
        orderedGroups.push({ kind: meta.kind, label: meta.label, hits });
        orderedHits.push(...hits);
      }
    }
    return { groups: orderedGroups, flatHits: orderedHits };
  }, [open, trimmed, searchIndex, groupMeta,catalog,guideData,focusId,isEn]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed]);

  useEffect(() => {
    if (!open || flatHits.length === 0) return;
    if (activeIndex >= flatHits.length) {
      setActiveIndex(0);
      return;
    }
    const el = itemRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex, flatHits.length]);

  if (!open) return null;

  const commitPick = (hit: SearchHit) => {
    if(hit.kind==="guide") onGuide?.(hit);else onPick(hit);
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (isImeEvent(event)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.target !== inputRef.current) return;
    if (event.key === 'ArrowDown') {
      if (flatHits.length === 0) return;
      event.preventDefault();
      setActiveIndex(index => (index + 1) % flatHits.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      if (flatHits.length === 0) return;
      event.preventDefault();
      setActiveIndex(index => (index - 1 + flatHits.length) % flatHits.length);
      return;
    }
    if (event.key === 'Enter') {
      const selected = flatHits[activeIndex];
      if (!selected) return;
      event.preventDefault();
      commitPick(selected);
    }
  };

  const applyHint = (hint: string) => {
    setQuery(hint);
    setActiveIndex(0);
    inputRef.current?.focus();
  };

  itemRefs.current = [];
  let runningIndex = 0;

  return (
    <div
      class="mv-search-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '7vh 16px 16px',
        backgroundColor: 'rgba(12, 10, 8, 0.86)',
        boxSizing: 'border-box',
      }}
    >
      <div
        class="mv-search-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Quick Search' : '全局瞬搜'}
        onKeyDown={handleKeyDown}
        style={{
          width: '100%',
          maxWidth: '640px',
          maxHeight: '82vh',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--cabinet, #1c1814)',
          border: '1px solid var(--brass-line, #6d5836)',
          borderRadius: '10px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          color: 'var(--ivory, #f0e6d2)',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        <div
          class="mv-search-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 14px',
            borderBottom: '1px solid var(--brass-line, #4b3d27)',
            backgroundColor: 'var(--ebony, #13100d)',
          }}
        >
          <span
            class="mv-search-sigil"
            aria-hidden="true"
            style={{
              color: 'var(--brass, #c9a45c)',
              fontSize: '14px',
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            /
          </span>
          <input
            ref={inputRef}
            class="mv-search-input"
            type="text"
            value={query}
            placeholder={guideData?(isEn?'Heroes, items, relics or build notes':'搜英雄、装备、纪念品、流派或简注'):isEn
              ? 'Search heroes, antiques, souvenirs, aliases or effects...'
              : '搜英雄、古董、纪念品、黑话或效果词…'}
            autoComplete="off"
            autoCorrect="off"
            spellcheck={false}
            aria-label={isEn ? 'Search keyword' : '搜索关键词'}
            aria-autocomplete="list"
            aria-controls="mv-search-results"
            onInput={event => {
              const target = event.currentTarget as HTMLInputElement;
              setQuery(target.value);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: 'var(--ivory, #f0e6d2)',
              fontSize: '15px',
              lineHeight: '22px',
            }}
          />
          {query && (
            <button
              type="button"
              class="mv-search-clear"
              onClick={() => applyHint('')}
              aria-label={isEn ? 'Clear search' : '清空搜索'}
              style={{
                border: '1px solid var(--brass-line, #4b3d27)',
                background: 'transparent',
                color: 'var(--dust, #a59882)',
                borderRadius: '4px',
                padding: '2px 8px',
                fontSize: '12px',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {isEn ? 'Clear' : '清空'}
            </button>
          )}
          <button
            type="button"
            class="mv-search-close"
            onClick={onClose}
            aria-label={isEn ? 'Close search' : '关闭搜索'}
            style={{
              border: '1px solid var(--brass-line, #4b3d27)',
              background: 'transparent',
              color: 'var(--dust, #a59882)',
              borderRadius: '4px',
              padding: '2px 8px',
              fontSize: '12px',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Esc
          </button>
        </div>

        <div
          id="mv-search-results"
          class="mv-search-body"
          role="listbox"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '10px 12px 12px',
          }}
        >
          {!trimmed ? (
            <div class="mv-search-empty" style={{ padding: '12px 4px' }}>
              <div
                class="mv-search-hint-title"
                style={{
                  fontSize: '12px',
                  color: 'var(--dust, #a59882)',
                  marginBottom: '10px',
                }}
              >
                {isEn ? 'Popular aliases & effect tags' : '常用黑话与效果词'}
              </div>
              <div
                class="mv-search-hints"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                {slangHints.map(hint => (
                  <button
                    key={hint}
                    type="button"
                    class="mv-search-hint-chip"
                    onClick={() => applyHint(hint)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      border: '1px solid var(--brass-line, #5d4a2d)',
                      backgroundColor: 'var(--ebony, #13100d)',
                      color: 'var(--brass, #d4b16a)',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>
          ) : flatHits.length === 0 ? (
            <div
              class="mv-search-no-results"
              style={{
                padding: '24px 8px',
                textAlign: 'center',
                fontSize: '13px',
                color: 'var(--dust, #a59882)',
              }}
            >
              {isEn
                ? `No entries matched "${trimmed}"`
                : `没有找到与「${trimmed}」匹配的条目`}
            </div>
          ) : (
            groups.map(group => (
              <section key={group.kind} class={`mv-search-group mv-search-group-${group.kind}`} style={{ marginBottom: '10px' }}>
                <div
                  class="mv-search-group-header"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '4px 6px 6px',
                    fontSize: '11px',
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    color: 'var(--brass, #c9a45c)',
                    borderBottom: '1px solid rgba(201, 164, 92, 0.16)',
                    marginBottom: '4px',
                  }}
                >
                  <span>{group.label}</span>
                  <span style={{ color: 'var(--dust, #a59882)', fontWeight: 400 }}>{group.hits.length}</span>
                </div>
                <div class="mv-search-group-list" style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  {group.hits.map(hit => {
                    const idx = runningIndex++;
                    const active = idx === activeIndex;
                    const hero = hit.kind === 'hero' ? lookup.heroes.get(hit.id) : undefined;
                    const antique = hit.kind === 'antique' ? lookup.antiques.get(hit.id) : undefined;
                    const souvenir = hit.kind === 'souvenir' ? lookup.souvenirs.get(hit.id) : undefined;
                    const sprite = hit.kind==="guide" ? hit.sprite : hero?.sprite ?? antique?.sprite ?? souvenir?.sprite;
                    const entity = hero ?? antique ?? souvenir;
                    const displayName = entity ? pickName(lang, entity) : hit.name;
                    const subtitle = hit.kind==="guide"?hit.meta:hero
                      ? (isEn ? hero.name : hero.nameEn)
                      : antique
                        ? (isEn
                          ? `Total ${antique.totalCost} · Scroll ${antique.scrollCost}`
                          : `总 ${antique.totalCost} · 卷 ${antique.scrollCost}`)
                        : souvenir
                          ? [souvenir.tier, isEn ? `${souvenir.heroCount} heroes` : `${souvenir.heroCount} 英雄可用`].filter(Boolean).join(' · ')
                          : hit.id;
                    const reasonLabel = hit.kind==="guide"?hit.matchReason:formatMatchReason(hit.matchReason, lang);

                    return (
                      <button
                        key={`${hit.kind}:${hit.id}`}
                        ref={el => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={active}
                        class={active ? 'mv-search-item mv-search-item-active' : 'mv-search-item'}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => commitPick(hit)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '7px 8px',
                          borderRadius: '6px',
                          border: active
                            ? '1px solid var(--brass, #c9a45c)'
                            : '1px solid transparent',
                          backgroundColor: active
                            ? 'rgba(201, 164, 92, 0.16)'
                            : 'transparent',
                          color: 'var(--ivory, #f0e6d2)',
                          textAlign: 'left',
                          cursor: 'pointer',
                          boxSizing: 'border-box',
                        }}
                      >
                        <span
                          class="mv-search-item-icon"
                          aria-hidden="true"
                          style={{
                            ...(sprite ? getSpriteStyle(sprite, catalog.sheets, 30) : {
                              display: 'inline-block',
                              width: '30px',
                              height: '30px',
                              backgroundColor: 'var(--ebony, #13100d)',
                            }),
                            borderRadius: '4px',
                            border: '1px solid var(--brass-line, #4b3d27)',
                            flexShrink: 0,
                          }}
                        />
                        <span
                          class="mv-search-item-main"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px',
                          }}
                        >
                          <span
                            class="mv-search-item-name"
                            style={{
                              fontSize: '14px',
                              fontWeight: 600,
                              color: 'var(--ivory, #f0e6d2)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {displayName}
                          </span>
                          <span
                            class="mv-search-item-meta"
                            style={{
                              fontSize: '11px',
                              color: 'var(--dust, #a59882)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {subtitle}
                          </span>
                        </span>
                        <span
                          class="mv-search-reason"
                          style={{
                            padding: '2px 7px',
                            borderRadius: '4px',
                            border: '1px solid rgba(201, 164, 92, 0.45)',
                            backgroundColor: 'rgba(201, 164, 92, 0.14)',
                            color: 'var(--brass, #e2c27f)',
                            fontSize: '11px',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {reasonLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        <div
          class="mv-search-footer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 14px',
            borderTop: '1px solid var(--brass-line, #4b3d27)',
            backgroundColor: 'var(--ebony, #13100d)',
            fontSize: '11px',
            color: 'var(--dust, #a59882)',
          }}
        >
          <span>{isEn ? '↑↓ Navigate · Enter Open · Esc Close' : '↑↓ 选择 · Enter 直达 · Esc 关闭'}</span>
          <span>{isEn ? 'Ctrl/Cmd + K or /' : 'Ctrl/Cmd + K 或 / 唤起'}</span>
        </div>
      </div>
    </div>
  );
}
