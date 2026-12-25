/** The production origin is used by the portable file and development previews. */
export const PUBLIC_HOME = 'https://sven-21.github.io/dota2-midway-vault/';

export function shareBase(from = typeof location === 'undefined' ? PUBLIC_HOME : location.href): string {
  const url = new URL(from);
  // Links should never share a local file path, private query, overlay mode or an old fragment.
  const primary = !/^https?:$/.test(url.protocol) ||
    /^(localhost|0\.0\.0\.0|127(?:\.\d+){3}|\[::1\]|.*\.local|.*\.pages\.dev)$/i.test(url.hostname) ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);
  const base = primary ? PUBLIC_HOME : url.origin + url.pathname.replace(/\/index\.html$/, '/');
  return base;
}

export function buildShareUrl(code: string, from?: string): string {
  return shareBase(from) + '#c=' + code;
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* Some webviews expose a clipboard object but deny access. */ }
  const area = document.createElement('textarea');
  const previous = document.activeElement;
  try {
    area.value = text;
    area.readOnly = true;
    area.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;font-size:16px';
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}
