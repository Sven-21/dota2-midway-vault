import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { pickName, t } from '../core/i18n';
import type { AntiqueLite, CatalogLite, Lang, SaveState } from '../types/schema';
import { FluidSprite, formatGold } from './CardTile';

export interface CabinetHeaderProps {
  catalog: CatalogLite;
  state: SaveState;
  isNewcomer: boolean;
  expanded: boolean;
  lang?: Lang;
  onToggleLang?: () => void;
  onToggleExpand: () => void;
  onOpenSearch: () => void;
  onOpenOverlay: () => void;
  onOpenSync: () => void;
  onOpenScreenshot: () => void;
  onOpenPoster: () => void;
  onOpenBackup: () => void;
  onSelectAntique: (id: string) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  batchSweepIds?: string[];
}

/** 单格时长 + 最大错峰 = 1.06s：上限 1.2s，且要赶在 App 于 1.1s 清空 batchSweepIds 之前播完。 */
const SWEEP_SLOT_MS = 380;
const SWEEP_SPREAD_MS = 680;

const ICONS = {
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M10.3 10.3l3.7 3.7',
  overlay: 'M2.5 3h11v10h-11zM2.5 6.3h11M2.5 9.6h11M6 6.3V13',
  sync: 'M13 6.5A5.2 5.2 0 0 0 3.6 5M3 9.5A5.2 5.2 0 0 0 12.4 11M3.3 2.2V5.2h3M12.7 13.8v-3h-3',
  screenshot: 'M2.5 5V2.5H5M11 2.5h2.5V5M13.5 11v2.5H11M5 13.5H2.5V11M5.5 8a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
  backup: 'M2.5 2.5h9l2 2v9h-11zM5.5 2.5V6h5V2.5M5 13.5V9h6v4.5',
  poster: 'M3.5 2h9v12h-9zM5.5 4.5h5v4h-5zM5.5 11h5',
} as const;

function ActionButton({ icon, label, short, hotkey, onClick }: {
  icon: keyof typeof ICONS;
  label: string;
  short: string;
  hotkey?: string;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      class={`mv-action mv-action--${icon}`}
      aria-label={label}
      title={hotkey ? `${label}（${hotkey}）` : label}
      onClick={onClick}
    >
      <svg viewBox="0 0 16 16" width="17" height="17" aria-hidden="true">
        <path d={ICONS[icon]} fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span>{short}</span>
      {hotkey && <kbd>{hotkey}</kbd>}
    </button>
  );
}

function LangSwitch({ lang, onToggleLang, compact = false }: {
  lang: Lang;
  onToggleLang: () => void;
  compact?: boolean;
}): JSX.Element {
  const isEn = lang === 'en';
  const selectLang = (next: Lang) => {
    if (next !== lang) onToggleLang();
  };
  return (
    <div
      class="mv-lang-switch"
      role="group"
      aria-label={t(lang, 'header.langToggle')}
      style={compact ? { marginLeft: 'auto' } : undefined}
    >
      <button
        type="button"
        class={lang === 'zh' ? 'mv-lang-opt is-active' : 'mv-lang-opt'}
        aria-pressed={lang === 'zh'}
        onClick={() => selectLang('zh')}
      >
        中文
      </button>
      <button
        type="button"
        class={lang === 'en' ? 'mv-lang-opt is-active' : 'mv-lang-opt'}
        aria-pressed={lang === 'en'}
        onClick={() => selectLang('en')}
      >
        EN
      </button>
    </div>
  );
}

export function CabinetHeader({
  catalog,
  state,
  isNewcomer,
  expanded,
  lang = 'zh',
  onToggleLang,
  onToggleExpand,
  onOpenSearch,
  onOpenOverlay,
  onOpenSync,
  onOpenScreenshot,
  onOpenPoster,
  onOpenBackup,
  onSelectAntique,
  soundEnabled,
  onToggleSound,
  batchSweepIds,
}: CabinetHeaderProps): JSX.Element {
  const isEn = lang === 'en';
  const [isNarrow, setIsNarrow] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 719px)').matches
      : false
  ));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 719px)');
    const onChange = (event: MediaQueryListEvent) => setIsNarrow(event.matches);
    setIsNarrow(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  const slots = useMemo(() => {
    const byId = new Map(catalog.antiques.map(antique => [antique.id, antique]));
    return catalog.bitsetOrder.achAntiques
      .map(id => byId.get(id))
      .filter((antique): antique is AntiqueLite => antique !== undefined);
  }, [catalog]);

  const owned = useMemo(() => new Set(state.antiques), [state.antiques]);
  const souvenirCount = useMemo(() => {
    const pool = new Set(catalog.bitsetOrder.poolSouvenirs);
    return state.souvenirs.filter(id => pool.has(id)).length;
  }, [catalog, state.souvenirs]);

  const target = catalog.meta.achievementTarget;
  const count = slots.filter(slot => owned.has(slot.id)).length;
  const remaining = Math.max(0, target - count);

  const sweepIds = batchSweepIds ?? [];
  const sweeping = sweepIds.length > 0;
  const sweepKey = sweepIds.join('|');
  const sweepOrder = useMemo(() => {
    const incoming = new Set(sweepIds);
    const hits = slots.filter(slot => incoming.has(slot.id));
    const step = hits.length > 1 ? Math.min(70, SWEEP_SPREAD_MS / (hits.length - 1)) : 0;
    return new Map(hits.map((slot, index) => [slot.id, Math.round(index * step)]));
  }, [sweepKey, slots]);

  const classes = ['mv-cabinet'];
  if (isNewcomer) classes.push('is-newcomer');
  if (expanded) classes.push('is-expanded');

  return (
    <header class={classes.join(' ')}>
      <div
        class="mv-cabinet-bar"
        style={isNarrow ? { flexWrap: 'wrap', rowGap: '4px', alignItems: 'center' } : undefined}
      >
        <h1 class="mv-cabinet-brand">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M16 1 29 8v15L16 31 3 23V8Z" fill="#68261e" stroke="#d9a441" stroke-width="1.5"/>
            <path d="m16 6 7 9-7 11-7-11zM9 15h14M16 6v20" fill="#ad5032" stroke="#ffdc8e" stroke-width="1.4"/>
            <path d="M16 11 19 15 16 20 13 15Z" fill="#fff0c6"/>
          </svg>
          {t(lang, 'brand.title')}
        </h1>

        <button
          type="button"
          class="mv-cabinet-toggle"
          aria-expanded={expanded}
          aria-controls="mv-cabinet-body"
          aria-label={t(lang, 'header.antiquesAria', {
            count,
            target,
            action: t(lang, expanded ? 'header.collapse' : 'header.expand'),
          })}
          onClick={onToggleExpand}
        >
          <span class="mv-cabinet-toggle-label">{t(lang, 'header.antiques')}</span>
          <strong>{count}/{target}</strong>
          <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
            <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        {isNarrow && onToggleLang && (
          <LangSwitch lang={lang} onToggleLang={onToggleLang} compact />
        )}

        {isNewcomer ? (
          <p class="mv-cabinet-hint">
            {t(lang, 'header.newcomerShort')}
          </p>
        ) : (
          <div class="mv-cabinet-status">
            <span class="mv-cabinet-pegs" aria-hidden="true">
              {Array.from({ length: target }, (_, index) => (
                <i key={index} class={index < count ? 'is-set' : ''} />
              ))}
            </span>
            <span class="mv-cabinet-stat">
              {t(lang, 'header.souvenirs')} <b>{souvenirCount}</b>/{catalog.bitsetOrder.poolSouvenirs.length}
            </span>
            <span class="mv-cabinet-stat">N5 <b>{state.n5Heroes.length}</b>/{catalog.bitsetOrder.n5Heroes.length}</span>
          </div>
        )}

        <nav
          class="mv-actions"
          aria-label={t(lang, 'header.navLabel')}
          style={isNarrow ? { width: '100%', marginLeft: 0, justifyContent: 'space-between' } : { alignItems: 'center' }}
        >
          <ActionButton
            icon="search"
            label={t(lang, 'header.searchAria')}
            short={t(lang, 'header.search')}
            hotkey="/"
            onClick={onOpenSearch}
          />
          <ActionButton
            icon="overlay"
            label={t(lang, 'header.overlayAria')}
            short={t(lang, 'header.overlay')}
            hotkey="M"
            onClick={onOpenOverlay}
          />
          {!window.__MIDWAY_INLINE_BUNDLE__ && <ActionButton
            icon="sync"
            label={t(lang, 'header.syncAria')}
            short={t(lang, 'header.sync')}
            onClick={onOpenSync}
          />}
          <ActionButton
            icon="screenshot"
            label={t(lang, 'header.screenshotAria')}
            short={t(lang, 'header.screenshot')}
            onClick={onOpenScreenshot}
          />
          <ActionButton
            icon="poster"
            label={t(lang, 'header.posterAria')}
            short={t(lang, 'header.poster')}
            onClick={onOpenPoster}
          />
          {!isNarrow && <ActionButton icon="backup" label={isEn ? 'Back up or restore' : '存档备份与恢复'}
            short={isEn ? 'Backup' : '存档'} onClick={onOpenBackup} />}
          {!isNarrow && onToggleLang && (
            <LangSwitch lang={lang} onToggleLang={onToggleLang} />
          )}
        </nav>
      </div>

      {expanded && (
        <div class="mv-cabinet-body" id="mv-cabinet-body">
          <div class="mv-cabinet-caption">
            <p>
              {remaining > 0
                ? <>{t(lang, 'header.cabinetRemain', { slots: slots.length, target })} <strong>{remaining}</strong> {t(lang, 'header.cabinetRemainUnit')}</>
                : <>{t(lang, 'header.cabinetDone')} <strong>{count}</strong>/{slots.length} {t(lang, 'header.cabinetDoneUnit')}</>}
            </p>
            <button type="button" class="mv-cabinet-sound" aria-pressed={soundEnabled} onClick={onToggleSound}>
              {t(lang, soundEnabled ? 'header.soundOn' : 'header.soundOff')}
            </button>
          </div>
          <ul class="mv-cabinet-slots">
            {slots.map(slot => {
              const displayName = pickName(lang, slot);
              const collected = owned.has(slot.id);
              const delay = sweepOrder.get(slot.id);
              const slotClass = ['mv-slot', collected ? 'is-collected' : 'is-missing'];
              if (delay !== undefined) slotClass.push('is-swept');
              return (
                <li key={slot.id}>
                  <button
                    type="button"
                    class={slotClass.join(' ')}
                    style={delay === undefined ? undefined : {
                      '--sweep-delay': `${delay}ms`,
                      '--sweep-ms': `${SWEEP_SLOT_MS}ms`,
                    }}
                    aria-label={t(lang, 'header.slotAria', {
                      name: displayName,
                      status: t(lang, collected ? 'header.collected' : 'header.missing'),
                      cost: formatGold(slot.totalCost),
                    })}
                    title={t(lang, 'header.slotTitle', {
                      name: displayName,
                      cost: formatGold(slot.totalCost),
                    })}
                    onClick={() => onSelectAntique(slot.id)}
                  >
                    <span class="mv-slot-art"><FluidSprite rect={slot.sprite} sheets={catalog.sheets} /></span>
                    <span class="mv-slot-name">{displayName}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {sweeping && <span key={sweepKey} class="mv-cabinet-sweep" aria-hidden="true" />}
    </header>
  );
}
