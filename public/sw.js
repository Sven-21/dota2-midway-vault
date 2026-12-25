/* global self, caches, crypto */
const scope = new URL(self.registration.scope);
const manifestUrl = new URL('offline-manifest.json', scope);
const cachePrefix = 'midway:' + scope.pathname + ':';
// Keep each running tab on one verified bundle. A new worker activates when old tabs close.
const deployment = 'development';
const markerUrl = new URL('__midway_offline_verified__?build=' + deployment, scope);
let verifiedName;

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function digest(bytes) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

async function cachedVersion() {
  if (verifiedName) return verifiedName;
  const names = (await caches.keys()).filter(name => name.startsWith(cachePrefix));
  for (const name of names.reverse()) {
    const cache = await caches.open(name);
    if (await cache.match(markerUrl)) return verifiedName = name;
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(manifestUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error('离线清单读取失败');
    const manifest = await response.json();
    const { version, files, ready } = manifest;
    if ((deployment !== 'development' && manifest.deployment !== deployment) ||
        !ready || !/^[a-f0-9]{64}$/.test(version) || !Array.isArray(files) || !files.length ||
        await digest(new TextEncoder().encode(JSON.stringify(files))) !== version) {
      throw new Error('离线清单校验失败');
    }
    const name = cachePrefix + version;
    const cache = await caches.open(name);
    const entries = new Set();
    if (await cache.match(markerUrl) && await completeCache(cache)) {
      verifiedName = name;
      return;
    }
    try {
      await cache.delete(markerUrl);
      for (const { path, size, sha256 } of files) {
        if (typeof path !== 'string' || !/^(?:[\w@.-]+\/)*[\w@.-]+$/.test(path) ||
            path.split('/').some(part => part === '.' || part === '..') ||
            !/^[a-f0-9]{64}$/.test(sha256) || !Number.isSafeInteger(size) || size < 0 || entries.has(path)) {
          throw new Error('离线清单包含无效资源');
        }
        entries.add(path);
        const url = new URL(path, scope);
        const resource = await fetch(url, { cache: 'no-store' });
        if (!resource.ok) throw new Error('离线资源读取失败 ' + path);
        const bytes = await resource.clone().arrayBuffer();
        if (bytes.byteLength !== size || await digest(bytes) !== sha256) throw new Error('离线资源校验失败 ' + path);
        await cache.put(url, resource);
      }
      await cache.put(markerUrl, new Response(JSON.stringify([...entries]), { headers: { 'Content-Type': 'application/json' } }));
      verifiedName = name;
    } catch (error) {
      await caches.delete(name);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = await cachedVersion();
    if (!keep) return;
    await Promise.all((await caches.keys()).filter(name => name.startsWith(cachePrefix) && name !== keep)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function completeCache(cache) {
  const marker = await cache.match(markerUrl);
  if (!marker) return false;
  const entries = await marker.json();
  for (const path of entries) if (!await cache.match(new URL(path, scope))) return false;
  return entries.length > 0;
}

self.addEventListener('message', event => {
  if (event.data?.type !== 'MIDWAY_VERIFY_OFFLINE' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const name = await cachedVersion();
    if (name && await completeCache(await caches.open(name))) {
      event.ports[0].postMessage({ type: 'MIDWAY_OFFLINE_READY', version: name.slice(cachePrefix.length) });
    }
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin ||
      !url.pathname.startsWith(scope.pathname) || url.href === manifestUrl.href) return;
  event.respondWith((async () => {
    const name = await cachedVersion();
    if (!name) return fetch(request);
    const cache = await caches.open(name);
    if (request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html')) {
      const shell = await cache.match(new URL('index.html', scope));
      if (shell) return shell;
    }
    return await cache.match(request) ?? fetch(request);
  })());
});
