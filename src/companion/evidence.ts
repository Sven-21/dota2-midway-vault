import type { ItemIdMap, OpenDotaRecentMatch } from '../types/schema';
import { marker, relicByN, relicByKey, hasProof } from './idIndex';

type ObjectMap = Record<string, unknown>;
type Slot = Observation['slots'][number];
type Entry = Observation['records'][number];
export type Observation = NonNullable<OpenDotaRecentMatch['purchasePreview']>;
const asNumber = (v: unknown) =>
  typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
export function eligibleDate(value: unknown) {
  const t = asNumber(value);
  return Number.isSafeInteger(t) && t >= Date.UTC(2026, 11, 3) / 1000 && t <= Date.now() / 1000 + 600;
}
export type PersonalRow = { heroId: string; day: string; preview: Observation };
export function personalRows(rows: OpenDotaRecentMatch[]): PersonalRow[] {
  const clean: PersonalRow[] = [];
  for (const row of rows) {
    if (!row.purchasePreview || !eligibleDate(row.startTime)) continue;
    clean.push({
      heroId: row.heroId,
      day: new Date(row.startTime! * 1000).toISOString().slice(0, 10),
      preview: row.purchasePreview,
    });
  }
  return clean;
}
// Deliberately use separate namespaces for numeric slot IDs and string event keys.
// Only allow known internal IDs to leave this projection. No account, raw key, match ID or peer data.
export function observe(own: ObjectMap, detail: ObjectMap, map: ItemIdMap): Observation {
  const checked = hasProof(map);
  const slots = Array.from({ length: 6 }, (_, n): Slot => {
    const raw = own['item_' + n];
    if (raw == null) return { state: 'absent' };
    const value = asNumber(raw);
    if (value === 0) return { state: 'empty' };
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) return { state: 'unknown' };
    if (value === marker)
      return checked ? { state: 'known', id: 'item_dark_carnival_souvenir_activator' } : { state: 'unknown' };
    const relic = relicByN.get(value);
    if (relic) return checked ? { state: 'known', id: relic } : { state: 'unknown' };
    const hit = map.byNumericId[String(value)];
    return hit && hit.numericId === value ? { state: 'known', id: hit.stableId } : { state: 'unknown' };
  });
  const keys = new Map<string, string | null>();
  for (const entry of Object.values(map.byNumericId)) {
    if (entry.numericId <= 0 || !entry.internalName.startsWith('item_')) continue;
    const key = entry.internalName.slice(5);
    keys.set(key, keys.has(key) && keys.get(key) !== entry.stableId ? null : entry.stableId);
  }
  const raw = own.purchase_log;
  const records: Entry[] = [];
  let excluded = 0;
  let log: Observation['log'] =
    raw == null ? 'missing' : !Array.isArray(raw) ? 'invalid' : raw.length ? 'observed' : 'empty';
  if (Array.isArray(raw)) {
    // Reject unbounded input without losing the independent terminal inventory.
    if (raw.length > 2048) {
      excluded = raw.length;
      log = 'invalid';
    } else
      for (const e of raw) {
        if (
          !e ||
          typeof e !== 'object' ||
          Array.isArray(e) ||
          !Number.isSafeInteger(e.time) ||
          Math.abs(e.time) > 86400 ||
          typeof e.key !== 'string' ||
          !/^[a-z0-9_]{1,96}$/.test(e.key)
        ) {
          excluded++;
          continue;
        }
        const relic = relicByKey.get(e.key);
        records.push({ time: e.time, id: relic ? (checked ? relic : null) : (keys.get(e.key) ?? null) });
      }
    if (raw.length && !records.length) log = 'invalid';
  }
  records.sort((a, b) => a.time - b.time);
  const win = detail.radiant_win;
  const leaver = asNumber(own.leaver_status),
    duration = asNumber(detail.duration);
  return {
    slots,
    records,
    log,
    excluded,
    activator:
      checked &&
      [
        'item_neutral',
        'item_0',
        'item_1',
        'item_2',
        'item_3',
        'item_4',
        'item_5',
        'backpack_0',
        'backpack_1',
        'backpack_2',
      ].some((k) => asNumber(own[k]) === marker),
    result: win === true || win === 1 ? 'flag' : win === false || win === 0 ? 'other' : 'unknown',
    leaver:
      leaver === 0
        ? 'none'
        : leaver === 1
          ? 'left'
          : Number.isInteger(leaver) && leaver >= 2 && leaver <= 6
            ? 'flagged'
            : 'unknown',
    outsideClock:
      Number.isSafeInteger(duration) && duration > 0 ? records.filter((r) => r.time > duration).length : 0,
  };
}
export function bySecond(records: Entry[]) {
  const times = new Map<number, (string | null)[]>();
  for (const e of records) {
    const same = times.get(e.time) ?? [];
    same.push(e.id);
    times.set(e.time, same);
  }
  return [...times.entries()].sort((a, b) => a[0] - b[0]);
}
export function asClock(time: number) {
  const s = Math.abs(time);
  return (
    (time < 0 ? '−' : '') + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
  );
}
