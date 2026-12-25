import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createSaveStore, saveStorageKeys } from '../src/core/saveStore';
import { backupFilename, readBackup } from '../src/core/backup';
import { buildShareUrl, PUBLIC_HOME } from '../src/core/share';
import { catalog, save } from './fixtures';
import type { StorageMode } from '../src/types/schema';

let id = 0;
const profile = () => ({ profileId: 'stable-' + ++id });
beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('reports mid-session storage loss and retries the latest changes once storage returns', async () => {
  const same = profile();
  const modes: StorageMode[] = [];
  const store = createSaveStore(catalog, { ...same, onStorageChange: mode => modes.push(mode) });
  await store.load();
  const denied = () => { throw new Error('quota'); };
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
  await store.toggle('souvenir', 'relic1');
  vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(denied);
  await store.toggle('antique', 'antique1');
  expect(modes).toEqual(['idb', 'idb_only', 'memory_only']);
  expect(JSON.parse(store.exportJson())).toMatchObject({ antiques: ['antique1'], souvenirs: ['relic1'] });
  vi.restoreAllMocks();
  expect((await store.load()).storageMode).toBe('idb');
  expect((await createSaveStore(catalog, same).load()).state).toMatchObject({ antiques: ['antique1'], souvenirs: ['relic1'] });
});

it.each([1, 2])('recovers divergent A/B and IDB writers (%i edits), invalidates stale replacement', async (edits) => {
  const same = profile();
  const recovered = vi.fn();
  const a = createSaveStore(catalog, { ...same, onRecovery: recovered });
  const b = createSaveStore(catalog, same);
  await a.load();
  await b.load();
  const deny = () => { throw new Error('denied'); };
  const d = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(deny);
  await b.toggle('antique', 'antique0');
  d.mockRestore();
  const fail = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(deny);
  for (let i = 0; i < edits; i++) await a.toggle('souvenir', 'relic' + i);
  const preview = a.previewImport(JSON.stringify(save({ antiques: [] })));
  if (!preview.ok) throw new Error(preview.error);
  fail.mockRestore();
  await expect(a.commitImport(preview, 'replace', preview.baseRevision)).rejects.toThrow('STALE_PREVIEW');
  expect(recovered).toHaveBeenCalledWith('merged');
  const result = await createSaveStore(catalog, same).load();
  expect(result.state.antiques).toEqual(['antique0']);
  expect(result.state.souvenirs.length).toBe(edits);
  await a.toggle('antique', 'antique0', 'manual', false);
  expect((await b.load()).state.antiques).toEqual([]);
});

it('does not undo another tab’s stamp when a stale UI requests the same outcome', async () => {
  const same = profile();
  const a = createSaveStore(catalog, same);
  const b = createSaveStore(catalog, same);
  await b.load();
  const first = await a.toggle('n5Hero', 'axe', 'manual', true);
  const again = await b.toggle('n5Hero', 'axe', 'manual', true);
  expect(again.state).toMatchObject({ n5Heroes: ['axe'], revision: first.state.revision });
  expect(again.undoToken).toBe('');
});

it('rescues a valid collection with broken metadata and preserves the damaged record separately', async () => {
  const same = profile();
  const key = [same.profileId, 'midway'];
  const a = createSaveStore(catalog, same);
  await a.toggle('souvenir', 'relic1');
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('dota2-midway-vault');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('saves', 'readwrite');
    const table = tx.objectStore('saves');
    const r = table.get(key);
    r.onsuccess = () => table.put({ ...r.result, stamps: null }, key);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  const keys = saveStorageKeys(same.profileId);
  localStorage.removeItem(keys.a);
  localStorage.removeItem(keys.b);
  const recovery = vi.fn();
  const b = createSaveStore(catalog, { ...same, onRecovery: recovery });
  expect((await b.load()).state.souvenirs).toEqual(['relic1']);
  expect(recovery).toHaveBeenCalledWith('damaged');
  const savedKeys = await new Promise<IDBValidKey[]>(resolve => {
    const req = db.transaction('saves').objectStore('saves').getAllKeys();
    req.onsuccess = () => resolve(req.result);
  });
  expect(savedKeys.some(k => Array.isArray(k) && k[0] === 'recovery' && k[1] === same.profileId)).toBe(true);
  db.close();
});

it('makes one additive sync undoable, refuses automatic single toggles and never writes owned/N5', async () => {
  const store = createSaveStore(catalog, profile());
  const result = await store.applyBatch({ antiques: ['antique0'], clearedHeroes: ['axe'], n5Heroes: ['axe'], ownedHeroes: ['axe'] },
    { additiveOnly: false, source: 'openDota', label: 'sync' });
  expect(result.addedCount).toBe(2);
  expect(result.state).toMatchObject({ antiques: ['antique0'], clearedHeroes: ['axe'], n5Heroes: [], ownedHeroes: [] });
  await expect(store.toggle('antique', 'antique0', 'openDota')).rejects.toThrow();
  expect(await store.undo(result.batchId)).toMatchObject({ antiques: [], clearedHeroes: [], n5Heroes: [], ownedHeroes: [] });
});

it('round-trips the v1 JSON collection, nickname and pins via a phone file picker', async () => {
  const from = createSaveStore(catalog, profile());
  await from.toggle('n5Hero', 'axe');
  await from.toggle('pin', 'relic1');
  await from.setNickname('微光');
  const source = from.exportJson();
  expect(source).not.toMatch(/"(stamps|clock|writer|accountId)"/);
  const file = new File(['\ufeff', source], backupFilename(), { type: 'application/json' });
  const to = createSaveStore(catalog, profile());
  const preview = to.previewImport(await readBackup(file));
  if (!preview.ok) throw new Error(preview.error);
  expect(JSON.parse(to.exportJson()).n5Heroes).toEqual([]);
  expect(await to.commitImport(preview, 'merge', preview.baseRevision)).toMatchObject({ nickname: '微光', pins: ['relic1'], n5Heroes: ['axe'] });
  expect(to.previewImport(JSON.stringify({ ...save({}), seasonId: 'other' })).ok).toBe(false);
  await expect(readBackup(new File([], 'empty.json'))).rejects.toThrow('EMPTY');
  await expect(readBackup(new File(['<html>'], 'wrong.json'))).rejects.toThrow('NOT_JSON');
  await expect(readBackup(new File(['a'.repeat(2000001)], 'huge.json'))).rejects.toThrow('TOO_LARGE');
});

it('strips overlay, local paths and arbitrary queries from share links', () => {
  const code = 'a'.repeat(54);
  for (const from of ['file:///folder/archive.html', 'http://127.0.0.1:4373/app/', 'http://localhost/?mode=overlay']) {
    expect(buildShareUrl(code, from)).toBe(PUBLIC_HOME + '#c=' + code);
  }
  for (const from of ['https://preview.pages.dev/', 'http://192.168.1.8:8080/', 'http://10.4.2.3/']) {
    expect(buildShareUrl(code, from)).toBe(PUBLIC_HOME + '#c=' + code);
  }
  expect(buildShareUrl(code, 'https://example.org/vault/index.html?mode=overlay&c=old#other')).toBe('https://example.org/vault/#c=' + code);
});

it('freezes all v1 code positions and excludes generated rates and invented match counts', () => {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
  const lite = read('data/catalog-lite.json');
  expect(lite.bitsetOrder).toEqual(read('scripts/etl/bitset-v1.json'));
  expect(lite.heroes.find((h: { id: string }) => h.id === 'arc_warden')).toMatchObject({ highRankGames: 22854, highRankWins: 11429 });
  const full = read('data/catalog-full.json');
  expect(JSON.stringify(full.heroDetails)).not.toMatch(/"(pickRate|popularityPct|sampleCount|count)":/);
  expect(read('data/source_manifest.json').sources.map((s: { name: string }) => s.name)).toContain('odota/dotaconstants');
});
