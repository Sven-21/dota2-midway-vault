import { useEffect, useRef } from 'preact/hooks';
import type { JSX } from 'preact';
import type { Lang } from '../types/schema';

export interface ShortcutHelpProps {
  open: boolean;
  lang?: Lang;
  onClose: () => void;
}

const SHORTCUTS_ZH: ReadonlyArray<{ keys: string; desc: string }> = [
  { keys: '/', desc: '瞬搜（亦可用 Ctrl / Cmd + K）' },
  { keys: '[ ]', desc: '切换上一位 / 下一位英雄' },
  { keys: 'F', desc: '翻看鉴赏台正反面' },
  { keys: 'Space', desc: '盖章入藏 / 取消当前卡片' },
  { keys: 'P', desc: '置顶 / 取消置顶当前卡片' },
  { keys: 'Z', desc: '撤销上一步盖章或操作' },
  { keys: 'M', desc: '切换局内极速表' },
  { keys: '?', desc: '打开 / 关闭本速查表' },
  { keys: 'Esc', desc: '关闭弹窗 / 退出当前面板' },
];

const SHORTCUTS_EN: ReadonlyArray<{ keys: string; desc: string }> = [
  { keys: '/', desc: 'Quick search (or Ctrl / Cmd + K)' },
  { keys: '[ ]', desc: 'Previous / next hero' },
  { keys: 'F', desc: 'Flip appraisal desk card' },
  { keys: 'Space', desc: 'Stamp / unstamp active card' },
  { keys: 'P', desc: 'Pin / unpin active card' },
  { keys: 'Z', desc: 'Undo last stamp or action' },
  { keys: 'M', desc: 'Toggle in-game overlay table' },
  { keys: '?', desc: 'Toggle this shortcut guide' },
  { keys: 'Esc', desc: 'Close dialog / exit panel' },
];

export function ShortcutHelp({ open, lang = 'zh', onClose }: ShortcutHelpProps): JSX.Element | null {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const isEn = lang === 'en';
  const shortcuts = isEn ? SHORTCUTS_EN : SHORTCUTS_ZH;

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      class="mv-help-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1250,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        backgroundColor: 'rgba(12, 10, 8, 0.86)',
        boxSizing: 'border-box',
      }}
    >
      <div
        class="mv-help-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Keyboard Shortcuts' : '快捷键速查表'}
        style={{
          width: '100%',
          maxWidth: '420px',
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
          class="mv-help-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid var(--brass-line, #4b3d27)',
            backgroundColor: 'var(--ebony, #13100d)',
          }}
        >
          <h2
            class="mv-help-title"
            style={{
              margin: 0,
              fontSize: '15px',
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: 'var(--brass, #d4b16a)',
            }}
          >
            {isEn ? 'Keyboard Shortcuts' : '快捷键速查表'}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            class="mv-help-close"
            onClick={onClose}
            aria-label={isEn ? 'Close shortcuts help' : '关闭快捷键帮助'}
            style={{
              border: '1px solid var(--brass-line, #4b3d27)',
              background: 'transparent',
              color: 'var(--dust, #a59882)',
              borderRadius: '4px',
              padding: '2px 8px',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            Esc
          </button>
        </div>

        <ul
          class="mv-help-list"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: '10px 16px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          {shortcuts.map(item => (
            <li
              key={item.keys}
              class="mv-help-row"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '6px 0',
                borderBottom: '1px solid rgba(201, 164, 92, 0.14)',
                fontSize: '13px',
              }}
            >
              <span class="mv-help-desc" style={{ color: 'var(--ivory, #f0e6d2)' }}>
                {item.desc}
              </span>
              <kbd
                class="mv-help-kbd"
                style={{
                  flexShrink: 0,
                  minWidth: '48px',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  border: '1px solid var(--brass, #a88747)',
                  backgroundColor: 'var(--ebony, #13100d)',
                  color: 'var(--brass, #e2c27f)',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: '12px',
                  fontWeight: 600,
                  textAlign: 'center',
                }}
              >
                {item.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
