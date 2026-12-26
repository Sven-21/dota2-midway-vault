import {augmentIndex,hasProof} from '../companion/idIndex';
import {observe,eligibleDate} from '../companion/evidence';
import { defaultAvailable } from './heroUnlock';
import type {
  CatalogLite, ItemIdMap, OpenDotaProfile, OpenDotaRecentMatch, OpenDotaSyncResult, SyncProgress,
} from '../types/schema';

import { parseDotaAccountId } from './accountId';
export { parseDotaAccountId } from './accountId';

const API = 'https://api.opendota.com/api';
const CACHE_TTL = 15 * 60_000;
const TIMEOUT = 6000;
const MAX_MATCHES = 10;
const EVENT_MODE = 19;
const EVENT_LOBBY = 12;
const MIDWAY_START = Date.UTC(2026, 11, 3) / 1000;
type JsonObject = Record<string, unknown>;
type SyncOptions = { profile?: OpenDotaProfile; signal?: AbortSignal; onProgress?: (progress: SyncProgress) => void };
interface RateWindow { until: number }
// The open dialog may reuse at most ten match IDs for one account.
let recent: { id: string; until: number; matches: string[] } | undefined;
let expireRecent: ReturnType<typeof setTimeout> | undefined;

export function clearRecentMatchCache(): void {
  if (expireRecent !== undefined) clearTimeout(expireRecent);
  expireRecent = undefined;
  recent = undefined;
}

let active: { id: number; controller: AbortController } | undefined;
let generation = 0;

class HttpError extends Error {
  constructor(readonly status: number, readonly retryAfterMs?: number) {
    super('OpenDota HTTP ' + status);
  }
}

const asObject = (value: unknown): JsonObject | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
const numeric = (value: unknown): number =>
  typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)) ? Number(value) : NaN;


function checkAbort(signal: AbortSignal): void {
  if (signal.aborted) throw signal.reason ?? new DOMException('操作已取消', 'AbortError');
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    checkAbort(signal);
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException('操作已取消', 'AbortError'));
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function retryTime(value: string | null): number | undefined {
  if (!value) return;
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * 1000;
  const timestamp = Date.parse(value);
  if (Number.isFinite(timestamp)) return Math.max(0, timestamp - Date.now());
}

async function requestOnce(path: string, signal: AbortSignal): Promise<unknown> {
  checkAbort(signal);
  const request = new AbortController();
  const relay = () => request.abort(signal.reason);
  signal.addEventListener('abort', relay, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutError = new DOMException('OpenDota 请求超时', 'TimeoutError');
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => request.abort(timeoutError), TIMEOUT);
    request.signal.addEventListener('abort', () => reject(request.signal.reason), { once: true });
  });
  const response = async () => {
    const result = await fetch(API + path, { method: 'GET', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: request.signal });
    if (!result.ok) throw new HttpError(result.status, retryTime(result.headers.get('Retry-After')));
    return result.json() as Promise<unknown>;
  };
  try {
    return await Promise.race([response(), limit]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', relay);
  }
}

async function request(path: string, signal: AbortSignal, onRetry?: (ms: number) => void,
  rate: RateWindow = { until: 0 }): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    let remaining = rate.until - Date.now();
    while (remaining > 0) {
      await delay(remaining, signal);
      remaining = rate.until - Date.now();
    }
    try {
      return await requestOnce(path, signal);
    } catch (error) {
      checkAbort(signal);
      if (!(error instanceof HttpError) || error.status !== 429) throw error;
      const wait = error.retryAfterMs ?? 500 * 2 ** attempt;
      rate.until = Math.max(rate.until, Date.now() + wait);
      if (wait > 30_000 || attempt >= 2) throw error;
      onRetry?.(wait);
    }
  }
}

function steamProfileUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const parsed = new URL(value);
    if (parsed.origin !== 'https://steamcommunity.com' || parsed.username || parsed.password) return;
    if (/^\/(?:profiles|id)\/[a-zA-Z0-9_-]+\/?$/.test(parsed.pathname)) return parsed.origin + parsed.pathname;
  } catch {
    // A missing or malformed optional profile URL is omitted.
  }
}

async function player(id: string, signal: AbortSignal, onRetry?: (ms: number) => void,
  rate?: RateWindow): Promise<OpenDotaProfile> {
  const payload = asObject(await request('/players/' + id, signal, onRetry, rate));
  const profile = asObject(payload?.profile);
  if (!profile) throw new HttpError(404);
  if (profile.account_id !== undefined && numeric(profile.account_id) !== Number(id)) throw new Error('OpenDota 玩家响应账号不符');
  return {
    accountId32: id,
    nickname: typeof profile.personaname === 'string' ? profile.personaname : '玩家 ' + id,
    profileUrl: steamProfileUrl(profile.profileurl),
  };
}

export async function fetchPlayerSummary(accountId32: string, signal = new AbortController().signal): Promise<OpenDotaProfile> {
  const account = parseDotaAccountId(accountId32);
  if (!account.ok) throw new Error(account.reason);
  return player(account.accountId32, signal);
}

const matchId = (value: unknown): string | undefined => {
  if (typeof value === 'number' && (!Number.isSafeInteger(value) || value <= 0)) return;
  const id = String(value);
  if (/^[1-9]\d{0,19}$/.test(id)) return id;
};

function possibleMidway(row: JsonObject): boolean {
  return numeric(row.game_mode) === EVENT_MODE && numeric(row.lobby_type) === EVENT_LOBBY &&
    (row.start_time == null || numeric(row.start_time) >= MIDWAY_START);
}

async function recentList(id: string, signal: AbortSignal, retry: (ms: number) => void, rate: RateWindow): Promise<string[]> {
  if (recent?.id === id && recent.until > Date.now()) return recent.matches;
  clearRecentMatchCache();
  const data = await request('/players/' + id + '/recentMatches', signal, retry, rate);
  checkAbort(signal);
  if (!Array.isArray(data)) throw new Error('OpenDota 对局列表格式不符');
  const seen = new Set<string>();
  const matches: string[] = [];
  for (const value of data) {
    const row = asObject(value);
    const id = matchId(row?.match_id);
    if (!row || !id || seen.has(id) || !possibleMidway(row)) continue;
    seen.add(id);
    matches.push(id);
    if (matches.length >= MAX_MATCHES) break;
  }
  recent = { id, until: Date.now() + CACHE_TTL, matches };
  expireRecent = setTimeout(clearRecentMatchCache, CACHE_TTL);
  return matches;
}

export async function syncPlayerMidway(accountId32: string, catalog: CatalogLite, idMap: ItemIdMap,
  opts: SyncOptions & { readOrders?: boolean } = {}): Promise<OpenDotaSyncResult> {
  const account = parseDotaAccountId(accountId32);
  // The event dictionary is kept in the on-demand OpenDota chunk.
  idMap = augmentIndex(idMap, catalog);
  const baseVerified = idMap.upstreamCommit === catalog.meta.upstreamCommit && idMap.version === catalog.meta.catalogVersion;
  const expanded = hasProof(idMap);
  // If the event extension cannot be verified, admit only ID pairs present in both checked catalogs.
  const originalIds = new Map(catalog.antiques.filter(a => a.numericId).map(a => [a.id, a.numericId]));
  if (!baseVerified) idMap = { ...idMap, byNumericId: {} };
  else if (!expanded) {
    idMap = { ...idMap, byNumericId: Object.fromEntries(Object.entries(idMap.byNumericId).filter(
      ([n,item]) => item.numericId === Number(n) &&
        (item.kind !== 'antique' || originalIds.get(item.stableId) === item.numericId),
    )) };
  }
  const result: OpenDotaSyncResult = {
    profile: null, matchesScanned: 0, newClearedHeroes: [], inferredOwnedHeroes: [], newAntiques: [],
    recentMatches: [], lastSuccessAt: null, status: 'network_error',
    unverifiedItems: !baseVerified || !expanded,
  };
  if (!account.ok) return result;
  if (opts.signal) checkAbort(opts.signal);
  active?.controller.abort(new DOMException('已开始另一批同步', 'AbortError'));
  const controller = new AbortController();
  const batch = ++generation;
  active = { id: batch, controller };
  const { signal } = controller;
  const relay = () => controller.abort(opts.signal?.reason);
  opts.signal?.addEventListener('abort', relay, { once: true });
  const check = () => {
    checkAbort(signal);
    if (active?.id !== batch) throw new DOMException('同步批次已经失效', 'AbortError');
  };
  const progress = (phase: SyncProgress['phase'], completed: number, total: number, retryAfterMs?: number) => {
    check();
    opts.onProgress?.({ phase, completed, total, retryAfterMs });
  };
  let completed = 0;
  let total = 0;
  const retry = (ms: number) => progress('retry', completed, total, ms);
  const rate = { until: 0 };
  try {
    const id = account.accountId32;
    progress('profile', 0, 0);
    result.profile = opts.profile?.accountId32 === id ? opts.profile : await player(id, signal, retry, rate);
    progress('list', 0, 0);
    const rows = await recentList(id, signal, retry, rate);
    check();
    total = rows.length;
    if (!total) return { ...result, status: 'no_midway_matches' };
    const heroes = new Map(catalog.heroes.map(hero => [hero.heroId, hero]));
    const antiques = new Set(catalog.antiques.map(antique => antique.id));
    const recent: Array<OpenDotaRecentMatch | undefined> = new Array(rows.length);
    let cursor = 0;
    const scan = async () => {
      while (cursor < rows.length) {
        check();
        const index = cursor++;
        const match = rows[index];
        let detail: JsonObject | undefined;
        try {
          detail = asObject(await request('/matches/' + match, signal, retry, rate));
        } catch (error) {
          if (!(error instanceof HttpError) || error.status !== 404) throw error;
        }
        check();
        if (detail && matchId(detail.match_id) === match && possibleMidway(detail) && eligibleDate(detail.start_time) && Array.isArray(detail.players)) {
          const players = detail.players.map(asObject).filter((p): p is JsonObject => Boolean(p));
          const radiantSlots = new Set(players.map(p => numeric(p.player_slot)));
          const squad = detail.players.length === 4 && players.length === 4 && radiantSlots.size === 4 &&
            [...radiantSlots].every(slot => Number.isInteger(slot) && slot >= 0 && slot < 128);
          const owners = players.filter(p => numeric(p.account_id) === Number(id));
          const own = squad && owners.length === 1 ? owners[0] : undefined;
          const hero = own && heroes.get(numeric(own.hero_id));
          if (own && hero) {
            const won = detail.radiant_win === true || detail.radiant_win === 1;
            const collected = new Set<string>();
            for (let itemSlot = 0; itemSlot < 6; itemSlot++) {
              const numericId = numeric(own['item_' + itemSlot]);
              if (!Number.isInteger(numericId) || numericId <= 0) continue;
              const item = idMap.byNumericId[String(numericId)];
              if (item?.numericId === numericId && item.kind === 'antique' && antiques.has(item.stableId)
                && (expanded || originalIds.get(item.stableId) === numericId)) {
                collected.add(item.stableId);
              }
            }
            const start = numeric(detail.start_time);
            recent[index] = { matchId: match, heroId: hero.id, won, antiques: [...collected], ...(opts.readOrders ? {purchasePreview:observe(own,detail,idMap)} : {}),
              startTime: Number.isFinite(start) ? start : undefined };
          }
        }
        progress('details', ++completed, total);
      }
    };
    await Promise.all(Array.from({ length: Math.min(2, rows.length) }, scan));
    check();
    const matches = recent.filter((match): match is OpenDotaRecentMatch => Boolean(match));
    result.matchesScanned = completed;
    result.unavailableDetails = completed - matches.length;
    if (!matches.length) return { ...result, status: 'details_unavailable' };
    const wonHeroes = new Set(matches.filter(match => match.won).map(match => match.heroId));
    const played = new Set(matches.map(match => match.heroId));
    return {
      ...result,
      status: 'ok',
      recentMatches: matches,
      newClearedHeroes: [...wonHeroes],
      inferredOwnedHeroes: catalog.heroes.filter(hero => played.has(hero.id) && !defaultAvailable(hero)).map(hero => hero.id),
      newAntiques: [...new Set(matches.flatMap(match => match.antiques))],
      lastSuccessAt: new Date().toISOString(),
    };
  } catch (error) {
    check();
    controller.abort(new DOMException('同步批次已结束', 'AbortError'));
    const status = error instanceof HttpError && error.status === 429 ? 'rate_limited'
      : error instanceof HttpError && [401, 403, 404].includes(error.status) && !result.profile ? 'private_profile'
      : 'network_error';
    return { ...result, status, matchesScanned: completed };
  } finally {
    opts.signal?.removeEventListener('abort', relay);
    if (active?.id === batch) active = undefined;
  }
}
