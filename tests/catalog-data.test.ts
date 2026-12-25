import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import type { CatalogLite } from '../src/types/schema';
import { decodeShareCode, encodeShareCode } from '../src/core/bitset';
import { save } from './fixtures';

const file = 'data/catalog-lite.json';
const corrections = [
  ['item_dc_keen_optic', 600, 200],
  ['item_dc_paladin_sword', 4950, 1000],
  ['item_dc_princes_knife', 4700, 750],
  ['item_dc_telescope', 5675, 0],
  ['item_slippers_of_the_abyss', 5800, 1150],
  ['item_wand_of_the_brine', 5500, 600],
] as const;

it.skipIf(!existsSync(file))('ETL 目录满足体积、位序、字典引用与六件古董价格契约', () => {
  const raw = readFileSync(file);
  const catalog = JSON.parse(raw.toString()) as CatalogLite;
  expect(gzipSync(raw).length).toBeLessThanOrEqual(30 * 1024);
  expect(catalog.meta).toMatchObject({ achievementTarget: 22, upstreamCommit: expect.stringMatching(/^[a-f0-9]{40}$/) });
  const { bitsetOrder: order } = catalog;
  expect([order.paidHeroes.length, order.n5Heroes.length, order.achAntiques.length,
    order.poolSouvenirs.length, order.clearedHeroes.length]).toEqual([22, 31, 26, 184, 31]);
  const heroes = new Set(catalog.heroes.map(hero => hero.id));
  const antiques = new Map(catalog.antiques.map(antique => [antique.id, antique]));
  const souvenirs = new Map(catalog.souvenirs.map(souvenir => [souvenir.id, souvenir]));
  expect(heroes.size).toBe(31);
  expect(souvenirs.size).toBe(186);
  expect([...order.paidHeroes, ...order.n5Heroes, ...order.clearedHeroes].every(id => heroes.has(id))).toBe(true);
  expect(order.achAntiques.every(id => antiques.get(id)?.countsForAchievement)).toBe(true);
  expect(order.poolSouvenirs.every(id => souvenirs.get(id)?.inPool)).toBe(true);
  expect(order.achAntiques).toContain('item_dc_vambrace');
  expect(catalog.souvenirs.every(item => !/<[^>]+>/.test(item.keywords))).toBe(true);
  for (const [id, totalCost, scrollCost] of corrections) expect(antiques.get(id)).toMatchObject({ totalCost, scrollCost });
  const code = encodeShareCode(save({ souvenirs: order.poolSouvenirs }), order);
  expect(decodeShareCode(code, order)).toMatchObject({ souvenirs: order.poolSouvenirs });
});
