import type { CatalogLite, HeroLite, MatchSnapshot } from '../types/schema';

export type Pool = 'all' | 'highRank';
export const limit = 100;
export type Counts = { id: string; games: number; wins: number | null; percent: number; runs: number };

// Keep release time, observation window, player rank and event difficulty separate.
export function validatedSnapshot(data?: MatchSnapshot) {
  if (!data || !/^[0-9a-f]{40}$/.test(data.revision) || !Number.isFinite(Date.parse(data.generated))) return;
  if (![data.start, data.end, data.runs, data.highRankRuns].every((n) => Number.isSafeInteger(n) && n > 0))
    return;
  if (data.start >= data.end || data.end > Date.parse(data.generated) / 1000 || data.highRankRuns > data.runs)
    return;
  return data;
}

export function counts(h: HeroLite, sample: MatchSnapshot | undefined, pool: Pool): Counts | undefined {
  if (!sample) return;
  const high = pool === 'highRank';
  const games = high ? h.highRankGames : h.sampleGames;
  const wins = high ? h.highRankWins : null;
  const runs = high ? sample.highRankRuns : sample.runs;
  if (games === undefined || !Number.isSafeInteger(games) || games < 1 || games > runs) return;
  if (high && (wins == null || !Number.isSafeInteger(wins) || wins < 0 || wins > games)) return;
  const percent = wins === null ? h.sampleFlagPct : (100 * wins) / games;
  if (percent === undefined || !Number.isFinite(percent) || percent < 0 || percent > 100) return;
  return { id: h.id, games, wins, percent, runs };
}

export function ranks(cat: CatalogLite, pool: Pool, sort: 'games' | 'rate' | 'pick') {
  const sample = validatedSnapshot(cat.meta.matchSnapshot);
  let last = -1,
    position = 0;
  return cat.heroes
    .map((h) => counts(h, sample, pool))
    .filter((r): r is Counts => !!r && r.games >= limit)
    .map((row) => ({
      ...row,
      metric: sort === 'rate' ? row.percent : sort === 'pick' ? row.games / row.runs : row.games,
    }))
    .sort((a, b) => b.metric - a.metric || b.games - a.games || a.id.localeCompare(b.id))
    .map((r, i) => {
      if (last !== r.metric) position = i + 1;
      last = r.metric;
      return { ...r, position };
    });
}

export function interval({ games: n, wins: k }: Pick<Counts, 'games' | 'wins'>) {
  if (!Number.isSafeInteger(n) || n < 1 || k === null || !Number.isSafeInteger(k) || n < k || k < 0) return '—';
  const z = 1.95996398454,
    p = k / n,
    a = 1 + (z * z) / n,
    c = (p + (z * z) / (2 * n)) / a,
    s = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / a;
  return [Math.max(0, c - s), Math.min(1, c + s)].map((v) => (100 * v).toFixed(2) + '%').join(' – ');
}
