import { useEffect, useRef } from 'preact/hooks';

export interface HotkeyHandlers {
  onSearch: () => void;
  onToggleOverlay: () => void;
  onPrevHero: () => void;
  onNextHero: () => void;
  onFlip: () => void;
  canStampActive?: boolean;
  onStampActive: () => void;
  onPinActive: () => void;
  onUndo: () => void;
  onHelp: () => void;
  onEscape: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable]:not([contenteditable="false"])'));
}

function isInteractiveButton(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
  const role = target.getAttribute('role');
  return role === 'button' || role === 'checkbox' || role === 'link' || role === 'option';
}

export function useHotkeys(handlers: HotkeyHandlers, disabled = false): void {
  const handlersRef = useRef(handlers);
  const disabledRef = useRef(disabled);

  handlersRef.current = handlers;
  disabledRef.current = disabled;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (disabledRef.current) return;
      if (event.isComposing || event.keyCode === 229) return;

      const current = handlersRef.current;
      const lowerKey = event.key.toLowerCase();

      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && lowerKey === 'k') {
        event.preventDefault();
        current.onSearch();
        return;
      }

      if (event.key === 'Escape') {
        current.onEscape();
        return;
      }

      if (isEditableElement(event.target) || isEditableElement(document.activeElement)) {
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      if (event.key === '/') {
        event.preventDefault();
        current.onSearch();
        return;
      }

      if (event.key === '?') {
        if (event.repeat) return;
        event.preventDefault();
        current.onHelp();
        return;
      }

      if (event.key === '[') {
        event.preventDefault();
        current.onPrevHero();
        return;
      }

      if (event.key === ']') {
        event.preventDefault();
        current.onNextHero();
        return;
      }

      if (lowerKey === 'm') {
        if (event.repeat) return;
        event.preventDefault();
        current.onToggleOverlay();
        return;
      }

      if (lowerKey === 'f') {
        if (event.repeat) return;
        event.preventDefault();
        current.onFlip();
        return;
      }

      if (lowerKey === 'p') {
        if (event.repeat) return;
        event.preventDefault();
        current.onPinActive();
        return;
      }

      if (lowerKey === 'z') {
        if (event.repeat) return;
        event.preventDefault();
        current.onUndo();
        return;
      }

      if (event.key === ' ' || event.code === 'Space') {
        if (event.repeat) return;
        if (current.canStampActive === false || isInteractiveButton(event.target)) return;
        event.preventDefault();
        current.onStampActive();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
