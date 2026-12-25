import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { encodeShareCode } from '../src/core/bitset';
import { createSaveStore, saveStorageKeys } from '../src/core/saveStore';
import { catalog, save } from './fixtures';

let profile = 0;
const partition = () => ({ profileId: 'vitest-' + ++profile });
beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('同区两标签以最新 IDB revision 合并，无关修改不会阻断撤销', async () => {
  const same = partition();
  const a = createSaveStore(catalog, same);
  const b = createSaveStore(catalog, same);
  expect((await a.load()).storageMode).toBe('idb');
  const [toggle] = await Promise.all([a.toggle('antique', 'antique0'), b.toggle('souvenir', 'relic1')]);
  const latest = await b.load();
  expect(latest.state).toMatchObject({ revision: 2, antiques: ['antique0'], souvenirs: ['relic1'] });
  expect(await a.undo(toggle.undoToken)).toMatchObject({ revision: 3, antiques: [], souvenirs: ['relic1'] });
  expect((await createSaveStore(catalog, { ...same, seasonId: 'other' }).load()).state).toMatchObject({ revision: 0, souvenirs: [] });
  expect((await createSaveStore(catalog, partition()).load()).state.revision).toBe(0);
});

it('撤销单项不能回滚队友标签对同一项的后续修改，5 秒后失效', async () => {
  const same = partition();
  const a = createSaveStore(catalog, same);
  const b = createSaveStore(catalog, same);
  const { undoToken } = await a.toggle('souvenir', 'relic0');
  await b.toggle('souvenir', 'relic0');
  await b.toggle('souvenir', 'relic0');
  expect((await a.undo(undoToken)).souvenirs).toEqual(['relic0']);
  const other = await a.toggle('souvenir', 'relic1');
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5100);
  expect((await a.undo(other.undoToken)).souvenirs).toContain('relic1');
});

it('批次只增并可撤销，OpenDota 入藏只能合并白名单字段', async () => {
  const store = createSaveStore(catalog, partition());
  await store.toggle('souvenir', 'relic0');
  const batch = await store.applyBatch({ souvenirs: ['relic1', 'relic1', 'unknown'], n5Heroes: ['axe'] },
    { source: 'recognizer', label: '截图', additiveOnly: false });
  expect(batch).toMatchObject({ addedCount: 1, skippedCount: 3,
    state: { souvenirs: ['relic0', 'relic1'], n5Heroes: [], evidence: { souvenir: { relic1: 'recognizer' } } } });
  expect((await store.undo(batch.batchId)).souvenirs).toEqual(['relic0']);
  await store.toggle('antique', 'antique0');
  const sync = await store.applyBatch({ n5Heroes: ['axe'], ownedHeroes: ['hero8'], antiques: [], clearedHeroes: ['axe'] },
    { source: 'openDota', label: '对局', additiveOnly: false });
  expect(sync.state).toMatchObject({ n5Heroes: [], ownedHeroes: [], antiques: ['antique0'], clearedHeroes: ['axe'] });
});

it('IndexedDB 不可用时使用最新有效 A/B 副本，坏槽回退，存储均不可用时提示', async () => {
  const same = partition();
  const store = createSaveStore(catalog, same);
  expect((await store.load()).storageMode).toBe('idb');
  await store.toggle('antique', 'antique0');
  await store.toggle('antique', 'antique1');
  const { a, b } = saveStorageKeys(same.profileId);
  const newest = [a, b].find(key => JSON.parse(JSON.parse(window.localStorage.getItem(key)!).payload).state.revision === 2)!;
  window.localStorage.setItem(newest, window.localStorage.getItem(newest)!.replace('antique1', 'antique8'));
  vi.stubGlobal('indexedDB', undefined);
  const restored = createSaveStore(catalog, same);
  expect(await restored.load()).toMatchObject({ storageMode: 'ls_fallback', state: { revision: 1, antiques: ['antique0'] } });
  await restored.toggle('antique', 'antique2');
  expect((await createSaveStore(catalog, same).load()).state.antiques).toEqual(['antique0', 'antique2']);
  vi.spyOn(window.Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  const memory = createSaveStore(catalog, partition());
  expect(await memory.load()).toMatchObject({ storageMode: 'memory_only', warning: expect.stringContaining('丢失') });
  await memory.toggle('antique', 'antique1');
  expect((await memory.load()).state.antiques).toEqual(['antique1']);
});

it('JSON 和分享码预览不改档，支持合并与覆盖，代码覆盖保留未编码收藏', async () => {
  const store = createSaveStore(catalog, partition());
  await store.toggle('antique', 'antique0');
  await store.toggle('antique', 'low-antique');
  await store.toggle('pin', 'hero:axe');
  await store.setNickname('初始');
  const json = store.previewImport(JSON.stringify(save({ antiques: ['antique1'], nickname: '朋友' })));
  expect(json).toMatchObject({ ok: true, added: { antiques: ['antique1'] }, removed: { antiques: ['antique0', 'low-antique'] } });
  expect(JSON.parse(store.exportJson()).antiques).toEqual(['antique0', 'low-antique']);
  expect((await store.commitImport(json, 'merge')).antiques).toEqual(['antique0', 'low-antique', 'antique1']);
  const code = encodeShareCode(save({ antiques: ['antique2'] }), catalog.bitsetOrder);
  expect(await store.commitImport(store.previewImport(code), 'replace')).toMatchObject({
    nickname: '初始', antiques: ['low-antique', 'antique2'], pins: ['hero:axe'],
  });
  expect(await store.commitImport(json, 'replace')).toMatchObject({ nickname: '朋友', antiques: ['antique1'], pins: [] });
  expect(store.previewImport('{"version":99}')).toHaveProperty('ok', false);
});
