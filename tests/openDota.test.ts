import { afterEach, expect, it, vi } from 'vitest';
import { clearRecentMatchCache, fetchPlayerSummary, parseDotaAccountId, syncPlayerMidway } from '../src/core/openDota';
import { catalog, itemMap } from './fixtures';

const startTime = Date.UTC(2026, 11, 25) / 1000;
const row = (id: number, extras: Record<string, unknown> = {}) => ({
  match_id: id, game_mode: 19, lobby_type: 12, start_time: startTime, ...extras,
});
const response = (value: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(value), { status, headers });
const profile = (id: number) => response({ profile: { account_id: id, personaname: '玩家 ' + id } });
const detail = (match: number, accountId: number, winner = true) => ({
  ...row(match), radiant_win: winner,
  players: [
    { account_id: accountId, player_slot: 0, hero_id: 11, item_0: 4000, item_neutral: 4002, difficulty: 6 },
    { account_id: 939, player_slot: 1, hero_id: 10, item_0: 4001 },
    { account_id: 940, player_slot: 2, hero_id: 12 },
    { player_slot: 3, hero_id: 13 },
  ],
});

afterEach(() => {
  clearRecentMatchCache();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('精确转换 SteamID64，拒绝越界 SteamID 和好友 ID', () => {
  expect(parseDotaAccountId('76561197960265729')).toEqual({ ok: true, accountId32: '1' });
  expect(parseDotaAccountId('76561202255233023')).toEqual({ ok: true, accountId32: '4294967295' });
  for (const invalid of ['0', '-1', '1e10', '76561197960265728', '76561202255233024', '4294967296']) {
    expect(parseDotaAccountId(invalid)).toHaveProperty('ok', false);
  }
});

it('最多扫描十局、详情并发二、列表缓存，只读取胜局通关与该玩家六格古董', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.UTC(2026, 11, 26));
  let inFlight = 0;
  let peak = 0;
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (url.endsWith('/players/30')) return profile(30);
    if (url.endsWith('/recentMatches')) return response([
      row(9999, { game_mode: 22 }), row(9998, { lobby_type: 7 }),
      ...Array.from({ length: 15 }, (_, i) => row(7000 + i)),
    ]);
    const id = Number(url.split('/').at(-1));
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise(resolve => setTimeout(resolve, 1));
    inFlight--;
    if (id === 7009) return response(detail(id, 555));
    return response(detail(id, 30, id === 7000));
  });
  vi.stubGlobal('fetch', fetch);
  const result = await syncPlayerMidway('30', catalog, itemMap);
  expect(result).toMatchObject({ status: 'ok', matchesScanned: 10, newClearedHeroes: ['axe'], newAntiques: ['antique0'] });
  expect(result.recentMatches).toHaveLength(9);
  expect(result).not.toHaveProperty('n5Heroes');
  expect(result).not.toHaveProperty('newN5Heroes');
  expect(peak).toBe(2);
  await syncPlayerMidway('30', catalog, itemMap);
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/recentMatches'))).toHaveLength(1);
  expect(fetch.mock.calls.filter(([url]) => url.includes('/matches/'))).toHaveLength(20);
});

it('429 按 Retry-After 和指数退避，不在超长退避时发新请求', async () => {
  vi.useFakeTimers();
  let attempts = 0;
  const fetch = vi.fn(async () => {
    attempts++;
    if (attempts === 1) return response({}, 429, { 'Retry-After': '2' });
    if (attempts === 2) return response({}, 429);
    return response({}, 429, { 'Retry-After': '150' });
  });
  vi.stubGlobal('fetch', fetch);
  const progress = vi.fn();
  const pending = syncPlayerMidway('31', catalog, itemMap, { onProgress: progress });
  await vi.advanceTimersByTimeAsync(1999);
  expect(attempts).toBe(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(attempts).toBe(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect((await pending).status).toBe('rate_limited');
  expect(attempts).toBe(3);
  expect(progress.mock.calls.map(([event]) => event.retryAfterMs)).toEqual([undefined, 2000, 1000]);
});

it('切换 ID 取消旧批次，即使旧 fetch 晚返回也无回调和结果', async () => {
  let late: (response: Response) => void = () => {};
  let oldSignal: AbortSignal | null | undefined;
  const fetch = vi.fn((url: string, init: RequestInit) => {
    if (url.endsWith('/players/32')) {
      oldSignal = init.signal;
      return new Promise<Response>(resolve => { late = resolve; });
    }
    if (url.endsWith('/players/33')) return Promise.resolve(profile(33));
    return Promise.resolve(response([]));
  });
  vi.stubGlobal('fetch', fetch);
  const oldProgress = vi.fn();
  const stale = syncPlayerMidway('32', catalog, itemMap, { onProgress: oldProgress });
  const observed = expect(stale).rejects.toMatchObject({ name: 'AbortError' });
  const fresh = await syncPlayerMidway('33', catalog, itemMap);
  late(profile(32));
  await observed;
  expect(oldSignal?.aborted).toBe(true);
  expect(oldProgress).toHaveBeenCalledTimes(1);
  expect(fresh).toMatchObject({ status: 'no_midway_matches', profile: { accountId32: '33' } });
});

it('6 秒超时返回空增量，详情失败不输出部分收藏', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  const pending = syncPlayerMidway('34', catalog, itemMap);
  await vi.advanceTimersByTimeAsync(6000);
  expect(await pending).toMatchObject({
    status: 'network_error', profile: null, newClearedHeroes: [], newAntiques: [], lastSuccessAt: null,
  });
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.endsWith('/players/35')) return profile(35);
    if (url.endsWith('/recentMatches')) return response([row(7010), row(7011)]);
    if (url.endsWith('/7010')) return response(detail(7010, 35));
    return response({}, 502);
  }));
  expect(await syncPlayerMidway('35', catalog, itemMap)).toMatchObject({
    status: 'network_error', newClearedHeroes: [], newAntiques: [], lastSuccessAt: null,
  });
});

it('查询只传账号，确认后才取对局，换人、关闭或到期后不复用列表', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(async (url: string) => url.endsWith('/recentMatches')
    ? response([]) : profile(Number(url.split('/').at(-1))));
  vi.stubGlobal('fetch', fetch);
  const first = await fetchPlayerSummary('41');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://api.opendota.com/api/players/41']);
  const sync = (id = '41') => syncPlayerMidway(id, catalog, itemMap, { profile: first });
  const listCount = () => fetch.mock.calls.filter(([url]) => url.endsWith('/recentMatches')).length;
  await sync();
  await sync();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(listCount()).toBe(1);
  vi.advanceTimersByTime(15 * 60_000);
  await sync();
  expect(listCount()).toBe(2);
  clearRecentMatchCache();
  await sync();
  expect(listCount()).toBe(3);
  expect((await sync('42')).profile?.accountId32).toBe('42');
  await sync();
  expect(listCount()).toBe(5);
});

it('只保留 Steam 公开资料路径，不保留图片、查询串或其他站点链接', async () => {
  const summary = async (url: string) => {
    vi.stubGlobal('fetch', async () => response({ profile: { account_id: 43, profileurl: url, avatar: 'unused' } }));
    return fetchPlayerSummary('43');
  };
  const main = await summary('https://steamcommunity.com/id/example/?lang=zh#top');
  expect(main.profileUrl).toBe('https://steamcommunity.com/id/example/');
  expect(main).not.toHaveProperty('avatarUrl');
  expect((await summary('https://example.org/id/example')).profileUrl).toBeUndefined();
});

it('详情全部不可用时保留未知状态，过期映射不会生成可写的古董候选', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.UTC(2026, 11, 26));
  let unavailable = true;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/players/45')) return profile(45);
    if (url.endsWith('/recentMatches')) return response([row(21)]);
    return unavailable ? response({}, 404) : response(detail(21, 45));
  });
  expect(await syncPlayerMidway('45', catalog, itemMap)).toMatchObject({
    status:'details_unavailable', unavailableDetails:1, newAntiques:[], lastSuccessAt:null,
  });
  unavailable = false;
  const limited = await syncPlayerMidway('45', catalog, {...itemMap,version:'wrong'});
  expect(limited).toMatchObject({status:'ok', unverifiedItems:true, newAntiques:[]});
  expect(limited.recentMatches[0]).not.toHaveProperty('purchasePreview');
});
