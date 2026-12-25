// @vitest-environment node

import { webcrypto, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

const workerSource = readFileSync('public/sw.js', 'utf8');
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const scope = 'https://example.test/nested/vault/';
type Listener = (event: Record<string, unknown>) => void;
type Cache = Map<string, Response>;

function worker({ corrupt = false, ready = true, deployment = 'development', published = deployment }: { corrupt?: boolean; ready?: boolean; deployment?: string; published?: string } = {}) {
  const handlers = new Map<string, Listener>();
  const buckets = new Map<string, Cache>();
  const body = '<!doctype html><title>Midway</title>';
  const files = [{ path: 'index.html', size: Buffer.byteLength(body), sha256: sha(body) }];
  const version = sha(JSON.stringify(files));
  const cacheApi = (bucket: Cache) => ({
    match: async (key: URL | Request) => bucket.get(key instanceof Request ? key.url : key.href)?.clone(),
    delete: async (key: URL) => bucket.delete(key.href),
    put: async (key: URL, value: Response) => { bucket.set(key.href, value); },
  });
  runInNewContext(workerSource.replace("const deployment = 'development';", "const deployment = '" + deployment + "';"), {
    URL, Response, TextEncoder, crypto: webcrypto,
    self: {
      registration: { scope }, addEventListener: (name: string, handler: Listener) => handlers.set(name, handler),
      skipWaiting: async () => {}, clients: { claim: async () => {} },
    },
    caches: {
      keys: async () => [...buckets.keys()],
      open: async (key: string) => {
        if (!buckets.has(key)) buckets.set(key, new Map());
        return cacheApi(buckets.get(key)!);
      },
      delete: async (key: string) => buckets.delete(key),
    },
    fetch: async (url: URL) => url.href.endsWith('offline-manifest.json')
      ? Response.json({ version, ready, files, deployment: published }) : new Response(corrupt ? body.replace('Midway', 'Broken') : body),
  });
  function wait(name: string, event: Record<string, unknown> = {}) {
    let pending: Promise<unknown> | undefined;
    handlers.get(name)?.({ waitUntil: (promise: Promise<unknown>) => { pending = promise; }, ...event });
    return pending;
  }
  async function readyMessages() {
    const messages: unknown[] = [];
    await wait('message', { data: { type: 'MIDWAY_VERIFY_OFFLINE' },
      ports: [{ postMessage: (message: unknown) => { messages.push(message); } }] });
    return messages;
  }
  return { wait, readyMessages, buckets, version };
}

it('子路径离线标记仅在完整资源包通过校验后发出', async () => {
  const instance = worker();
  expect(await instance.readyMessages()).toEqual([]);
  await instance.wait('install');
  await instance.wait('activate');
  expect(await instance.readyMessages()).toEqual([{ type: 'MIDWAY_OFFLINE_READY', version: instance.version }]);
  instance.buckets.values().next().value!.delete(scope + 'index.html');
  expect(await instance.readyMessages()).toEqual([]);
});

it('损坏资源和未完成清单都阻止离线就绪', async () => {
  for (const options of [{ corrupt: true }, { ready: false }]) {
    const instance = worker(options);
    await expect(instance.wait('install')).rejects.toThrow('校验失败');
    expect(await instance.readyMessages()).toEqual([]);
    expect(instance.buckets.size).toBe(0);
  }
});

it('发布切换中不接收其他版本的资源清单，也不会提前接管打开中的页面', async () => {
  const wrong = worker({ deployment: 'old', published: 'new' });
  await expect(wrong.wait('install')).rejects.toThrow('校验失败');
  expect(wrong.buckets.size).toBe(0);
  const current = worker({ deployment: 'new' });
  await current.wait('install');
  await current.wait('activate');
  expect(await current.readyMessages()).toHaveLength(1);
  expect(workerSource).not.toContain('skipWaiting(');
});
