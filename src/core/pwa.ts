export const OFFLINE_READY_EVENT = 'midway:offline-ready';

let listening = false;

export function registerOfflineAfterInteraction(): void {
  if (listening || typeof navigator === 'undefined' || !('serviceWorker' in navigator) ||
      typeof window === 'undefined' || !['https:', 'http:'].includes(window.location.protocol) || !window.isSecureContext) return;
  listening = true;
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    window.removeEventListener('click', start, true);
    window.removeEventListener('keydown', start, true);
    const scope = new URL('./', window.location.href);
    void navigator.serviceWorker.register(new URL('sw.js', scope), { scope: scope.pathname })
      .then(async registration => {
        const ready = await navigator.serviceWorker.ready;
        const worker = ready.active ?? registration.active;
        if (!worker || ready.scope !== registration.scope) return;
        const channel = new MessageChannel();
        const timer = window.setTimeout(() => channel.port1.close(), 5000);
        channel.port1.onmessage = event => {
          window.clearTimeout(timer);
          channel.port1.close();
          if (event.data?.type !== 'MIDWAY_OFFLINE_READY') return;
          document.documentElement.dataset.offlineReady = 'true';
          window.dispatchEvent(new CustomEvent(OFFLINE_READY_EVENT, { detail: event.data }));
        };
        worker.postMessage({ type: 'MIDWAY_VERIFY_OFFLINE' }, [channel.port2]);
      })
      .catch(() => { /* The web app continues online if installation fails. */ });
  };
  window.addEventListener('click', start, { capture: true });
  window.addEventListener('keydown', start, { capture: true });
}
