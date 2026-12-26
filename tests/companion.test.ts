import { readFileSync } from 'node:fs';
import { expect, it, vi, afterEach } from 'vitest';
import type { CatalogLite, CatalogFull, ItemIdMap } from '../src/types/schema';
import { counts, interval, ranks, validatedSnapshot, limit } from '../src/companion/stats';
import { asClock, bySecond, eligibleDate, observe } from '../src/companion/evidence';
import { augmentIndex, hasProof, marker, relicByN } from '../src/companion/idIndex';
import { guideHits } from '../src/companion/guideSearch';
import proof from '../src/companion/ids.json';

const read = (path: string) => JSON.parse(readFileSync('data/' + path + '.json', 'utf8'));
const cat: CatalogLite = read('catalog-lite');
const full: CatalogFull = read('catalog-full');
const base: ItemIdMap = read('item_id_map');
const checked = augmentIndex(base, cat);
const snapshot = cat.meta.matchSnapshot!;
const hero = cat.heroes[0];

afterEach(() => {
  vi.useRealTimers();
});

it('pins the two denominators and rejects partial, malformed or stale snapshot metadata', () => {
  const source = read('source_manifest').sources.find(
    (s: { name: string }) => s.name === 'ImBIOS/midway-of-madness'
  );
  expect(validatedSnapshot(snapshot)).toMatchObject({
    revision: source.commitSha,
    generated: source.snapshotAt,
  });
  expect(snapshot).toMatchObject({ runs: 2883245, highRankRuns: 352884 });
  expect(cat.heroes.reduce((n, h) => n + h.sampleGames!, 0)).toBe(snapshot.runs * 4 - 11);
  expect(cat.heroes.reduce((n, h) => n + h.highRankGames, 0)).toBe(snapshot.highRankRuns * 4);
  for (const h of cat.heroes) {
    expect(h.partnerHints).toHaveLength(3);
    expect(h.partnerHints!.every((k) => k !== h.id && cat.heroes.some((other) => other.id === k))).toBe(true);
    expect(counts(h, snapshot, 'all')).toMatchObject({
      games: h.sampleGames,
      wins: null,
      percent: h.sampleFlagPct,
      runs: snapshot.runs,
    });
    expect(counts(h, snapshot, 'highRank')).toMatchObject({
      games: h.highRankGames,
      wins: h.highRankWins,
      runs: snapshot.highRankRuns,
    });
  }
  expect(interval({ games: 200, wins: null })).toBe('—');
  expect(interval({ games: 100, wins: 50 })).toBe('40.38% – 59.62%');
  for (const bad of [
    { start: snapshot.end },
    { end: 5e10 },
    { revision: 'unknown' },
    { generated: 'bad' },
    { highRankRuns: 1e9 },
  ]) {
    expect(validatedSnapshot({ ...snapshot, ...bad })).toBeUndefined();
  }
  expect(ranks({ ...cat, meta: { ...cat.meta, matchSnapshot: undefined } }, 'all', 'rate')).toEqual([]);
});

it('keeps tied ranks at the published precision, excludes small samples, and never infers wins', () => {
  const rows = ranks(
    {
      ...cat,
      heroes: [99, 100, 101, 130].map((n, i) => ({
        ...hero,
        id: 'case' + i,
        sampleGames: n,
        sampleFlagPct: i === 0 ? 99 : i === 3 ? 40 : 50,
      })),
    },
    'all',
    'rate'
  );
  expect(rows.map((r) => [r.position, r.games, r.wins])).toEqual([
    [1, 101, null],
    [1, 100, null],
    [3, 130, null],
  ]);
  expect(limit).toBe(100);
  expect(counts({ ...hero, highRankWins: hero.highRankGames + 1 }, snapshot, 'highRank')).toBeUndefined();
  expect(counts({ ...hero, sampleFlagPct: NaN }, snapshot, 'all')).toBeUndefined();
  for (const scope of ['highRank', 'all'] as const) {
    const byAppearances = ranks(cat, scope, 'pick');
    expect(byAppearances.map((r) => r.id)).toEqual(ranks(cat, scope, 'games').map((r) => r.id));
    expect(byAppearances.reduce((s, r) => s + r.metric, 0)).toBeCloseTo(4, 4);
  }
});

it('checks every event mapping against the exact catalog and rejects conflicting revisions or IDs', () => {
  expect(hasProof(checked)).toBe(true);
  expect(checked).not.toBe(base);
  expect(Object.keys(proof.entries)).toHaveLength(218);
  expect(new Set(Object.values(proof.entries).map((row) => row[0])).size).toBe(218);
  for (const a of cat.antiques) {
    const entry = checked.byNumericId[String((proof.entries as Record<string, number[]>)[a.id][0])];
    expect(entry).toMatchObject({ stableId: a.id, kind: 'antique' });
  }
  expect(new Set(relicByN.values())).toEqual(new Set(cat.souvenirs.map((s) => s.id)));
  expect(hasProof(augmentIndex({ ...base, version: 'stale' }, cat))).toBe(false);
  expect(hasProof(augmentIndex(base, { ...cat, meta: { ...cat.meta, upstreamCommit: 'unknown' } }))).toBe(
    false
  );
  const broken = structuredClone(base);
  broken.byNumericId[String(marker)] = Object.values(base.byNumericId)[0];
  expect(hasProof(augmentIndex(broken, cat))).toBe(false);
  expect(observe({ item_neutral: marker }, {}, base).activator).toBe(false);
});

it('projects only the selected player and preserves duplicates, ties, missing slots and distinct clocks', () => {
  const log = [
    { time: 83, key: 'blink' },
    { time: 83, key: 'blink' },
    { time: -5, key: 'untrusted_key' },
    { time: NaN, key: 'bad' },
  ];
  const result = observe(
    {
      item_0: 1,
      item_1: 0,
      item_2: 999999,
      item_neutral: marker,
      purchase_log: log,
      account_id: 77,
      player_slot: 3,
      personaname: 'private label',
    },
    { duration: 50, radiant_win: 'true', ascension_level: 6 },
    checked
  );
  expect(bySecond(result.records)).toEqual([
    [-5, [null]],
    [83, ['item_blink', 'item_blink']],
  ]);
  expect(result.slots.map((s) => s.state)).toEqual(['known', 'empty', 'unknown', 'absent', 'absent', 'absent']);
  expect(result).toMatchObject({
    log: 'observed',
    activator: true,
    excluded: 1,
    outsideClock: 2,
    result: 'unknown',
  });
  expect(asClock(-5)).toBe('−00:05');
  expect(JSON.stringify(result)).not.toMatch(
    /account_id|player_slot|private label|untrusted_key|ascension_level/
  );
  expect(observe({}, {}, checked).log).toBe('missing');
  expect(observe({ purchase_log: [] }, {}, checked).log).toBe('empty');
  for (const raw of [[{}], {}, Array(2049).fill(log[0])])
    expect(observe({ purchase_log: raw }, {}, checked).log).toBe('invalid');
});

it('does not accept an unknown, pre-event or future match date', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.UTC(2026, 11, 26));
  expect(eligibleDate(Date.UTC(2026, 11, 15) / 1000)).toBe(true);
  for (const value of [undefined, null, NaN, 0, Date.UTC(2026, 11, 1) / 1000, Date.now() / 1000 + 601])
    expect(eligibleDate(value)).toBe(false);
});

it('guide search returns the canonical long Chinese note and original build stage', () => {
  const phrase = '反击螺旋取消冷却，命中的敌人对斧王的普攻伤害降低，可叠加。';
  const hit = guideHits(phrase, cat, full, 'axe', false)[0];
  expect(hit).toMatchObject({ hero: 'axe', stage: 'late', slot: { note: phrase } });
  expect(hit.meta).toContain(phrase);
  expect(
    guideHits('跳决斗', cat, full, 'legion_commander', false).some((r) => r.slot?.note === '跳决斗炸人群')
  ).toBe(true);
  expect(guideHits('跳刀', cat, full, 'legion_commander', false).length).toBeGreaterThan(0);
  expect(guideHits(phrase, cat, null, 'axe', false)).toHaveLength(0);
});
