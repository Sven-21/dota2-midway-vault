import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { FluidSprite } from '../ui/CardTile';
import type { SpriteRect } from '../types/schema';
import type { VM, Band } from './model';
const paths = {
  mark: 'M12 1.7 22 8l-3 11-7 3.5L5 19 2 8Z M12 4.7 14.2 10 19 11.6 14.2 13.3 12 19 10 13.3 5 11.6 10 10Z',
  search: 'M17 17l4.2 4.2 M18.5 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  menu: 'M4 8h16M4 16h16M9 5v6m6 2v6',
  arrow: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'M5 5l14 14M19 5 5 19',
  star: 'M12 2l3 6.4L22 9.6l-5 5 .9 7.1L12 18.2l-6 3.5 1-7.1-5-5 6.9-1.2Z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5m0-9v.2',
  diamond: 'M2 9l4-5h12l4 5-10 12L2 9Zm0 0h20M9 4 7 9l5 12 5-12-2-5',
  check: 'm4 13 5 5L20 6',
  book: 'M4 4q4-2 8 1 4-3 8-1v16q-4-2-8 1-4-3-8-1ZM12 5v16',
  pen: 'm3 21 5-1L21 7l-4-4L4 16l-1 5zM14 6l4 4',
  pin: 'M7 3h10l-1 7 3 4v1H5v-1l3-4Zm5 12v7',
  share: 'M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2',
  bars: 'M4 20V9m8 11V4m8 16v-7',
  back: 'M9 5 2 12l7 7M2 12h19',
  swap: 'M2 7h18l-4-4M22 17H4l4 4',
  undo: 'M3 4v7h7m-7 0a9 9 0 1 1 1.9 7',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
};
export const Icon = ({ id, size = 18 }: { id: keyof typeof paths; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width={id === 'mark' ? 1.3 : 1.8}
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d={paths[id]} />
    {id === 'mark' && (
      <path
        fill="currentColor"
        stroke="none"
        d="M12 4.7 14.2 10 19 11.6 14.2 13.3 12 19 10 13.3 5 11.6 10 10Z"
      />
    )}
  </svg>
);
export function Pic({ v, obj, size = '' }: { v: VM; obj?: { sprite: SpriteRect } | null; size?: string }) {
  return (
    <span class={'tv-pic ' + size}>
      <FluidSprite rect={obj?.sprite} sheets={v.cat.sheets} />
    </span>
  );
}
export function Seg<T extends string>({
  items,
  value,
  on,
  label,
  kind = '',
}: {
  items: readonly (readonly [T, string])[];
  value: T;
  on: (s: T) => void;
  label: string;
  kind?: string;
}) {
  return (
    <div class={'tv-seg ' + kind} role="group" aria-label={label}>
      {items.map(([id, n]) => (
        <button key={id} type="button" aria-pressed={value === id} data-key={id} onClick={() => on(id)}>
          {n}
        </button>
      ))}
    </div>
  );
}
export function Difficulty({ v, rank = false }: { v: VM; rank?: boolean }) {
  const { m, l, bandName } = v;
  function choose(b: Band) {
    if (rank) {
      m.change({ rBand: b, general: false });
      return;
    }
    m.change({ band: b });
  }
  return (
    <Seg<Band>
      items={(['all', 'low', 'mid', 'high'] as Band[]).map((k) => [k, bandName(k)])}
      value={rank ? m.view.rBand : m.view.band}
      label={l('选择难度', 'Choose difficulty')}
      on={choose}
      kind="tv-level"
    />
  );
}
export function SearchBox({
  value,
  set,
  label,
  focus = false,
}: {
  value: string;
  set: (q: string) => void;
  label: string;
  focus?: boolean;
}) {
  const inp = useRef<HTMLInputElement>(null);
  return (
    <label class="tv-search">
      <Icon id="search" />
      <input
        ref={inp}
        type="search"
        aria-label={label}
        placeholder={label}
        autoFocus={focus}
        spellcheck={false}
        autoComplete="off"
        value={value}
        onInput={(e) => set(e.currentTarget.value)}
      />
      {value && (
        <button
          type="button"
          aria-label={document.documentElement.lang === 'en' ? 'Clear search' : '清空搜索'}
          onClick={() => {
            set('');
            inp.current?.focus();
          }}
        >
          <Icon id="close" size={17} />
        </button>
      )}
    </label>
  );
}
export function Empty({ text, children }: { text: string; children?: ComponentChildren }) {
  return (
    <div class="tv-empty" role="status">
      <p>{text}</p>
      {children}
    </div>
  );
}
export function Panel({ v, title, children }: { v: VM; title: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => v.m.open(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const prior = document.activeElement;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (el.showModal && !el.open) el.showModal();
    else el.setAttribute('open', '');
    el.querySelector('input')?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = old;
      el.close?.();
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      class="tv tv-sheet"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current!.getBoundingClientRect();
          if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) close();
        }
      }}
    >
      <div class="tv-sheet-head">
        <h2>{title}</h2>
        <button aria-label={v.l('关闭', 'Close')} class="tv-icon" onClick={close}>
          <Icon id="close" />
        </button>
      </div>
      <div class="tv-sheet-body">{children}</div>
    </dialog>
  );
}
export const digits = (n: number) => n.toLocaleString('en-US');
export const rate = (a: number, b: number) => (b > 0 ? ((100 * a) / b).toFixed(1) + '%' : '—');
