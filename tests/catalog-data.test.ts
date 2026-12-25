import { createSaveStore } from '../src/core/saveStore';
import { defaultAvailable, unlockLabel } from '../src/core/heroUnlock';
import { recommendNextHeroes } from '../src/core/recommender';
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

it('活动价表独立于 v1 位序。未列价英雄的拥有状态只由玩家确认，支持 JSON 恢复', async () => {
  const c = JSON.parse(readFileSync(file, 'utf8')) as CatalogLite;
  const order = JSON.parse(readFileSync('scripts/etl/bitset-v1.json', 'utf8'));
  expect(c.bitsetOrder).toEqual(order);
  expect(c.heroes.filter(defaultAvailable)).toHaveLength(8);
  expect(c.heroes.filter(h => h.unlock === 'story')).toHaveLength(10);
  const hero = (id: string) => c.heroes.find(h => h.id === id)!;
  expect(hero('kez')).toMatchObject({ unlock: 'cogs', unlockCost: 100 });
  expect(hero('windrunner')).toMatchObject({ unlock: 'story', unlockCost: 100 });
  expect(unlockLabel(hero('bex'), 'zh')).toBe('未列齿轮价');
  expect(defaultAvailable(hero('bex'))).toBe(false);
  expect(recommendNextHeroes(save(), c, 31).some(h => h.heroId === 'bex')).toBe(false);
  const store = createSaveStore(c, { profileId: 'catalog-unlisted' });
  await store.load();
  await store.toggle('ownedHero', 'bex', 'manual', true);
  const backup = store.exportJson();
  expect(JSON.parse(backup).ownedHeroes).toContain('bex');
  const deck = save({ ownedHeroes: ['kez'], n5Heroes: ['bex'], clearedHeroes: ['bex'] });
  const code = encodeShareCode(deck, order);
  expect(code).toHaveLength(54);
  expect(encodeShareCode({ ...deck, ownedHeroes: ['bex', 'kez'] }, c.bitsetOrder)).toBe(code);
  expect(decodeShareCode('#c=' + code, c.bitsetOrder)).toMatchObject({ ownedHeroes: ['kez'], n5Heroes: ['bex'], clearedHeroes: ['bex'] });
  const merged = await store.commitImport(store.previewImport(code), 'replace');
  expect(new Set(merged.ownedHeroes)).toEqual(new Set(['kez', 'bex']));
  await store.toggle('ownedHero', 'bex', 'manual', false);
  expect((await store.commitImport(store.previewImport(backup), 'merge')).ownedHeroes).toContain('bex');
});

it('中英文内置冷却使用同一份活动数值，英雄技能不关联到错误的纪念品', () => {
  const full = JSON.parse(readFileSync('data/catalog-full.json', 'utf8'));
  for (const [name, seconds] of Object.entries({ clasureme_cloak: 5, miasma_fang: 5, spiteblood_gland: 6 })) {
    const item = full.souvenirDetails['item_dark_carnival_relic_' + name];
    expect(Number(item.cooldown)).toBe(seconds);
    expect(item.descBlocks.join(' ')).toContain('内置冷却 ' + seconds + ' 秒');
    expect(item.descBlocksEn.join(' ')).toContain('every ' + seconds + ' seconds');
  }
  expect(JSON.stringify(full.heroDetails.crystal_maiden.coreAugments)).not.toContain('Crystal Nova');
  expect(full.heroDetails.crystal_maiden.coreAugments[0].souvenirId).toBe('item_dark_carnival_relic_chilling_cane');
});

it('推荐文案区分活动技能、纪念品联动和可选词缀', () => {
  const heroes = JSON.parse(readFileSync('data/catalog-full.json', 'utf8')).heroDetails;
  const hint = (id: string, item: string) => heroes[id].souvenirHints['item_dark_carnival_relic_' + item];
  expect(hint('kunkka', 'tiny_boat').summaryEn).toContain('miniature Ghostship');
  expect(JSON.stringify(heroes.kunkka.buildRoutes)).not.toContain('Aghs Torrent Storm');
  expect(hint('sniper', 'training_scope').summaryEn).toContain('faster shot');
  expect(hint('lina', 'arcane_bolt').summary).toContain('焰衣');
  expect(hint('dazzle', 'dezun_charm').summary).toContain('物理护盾');
  expect(hint('mars', 'total_rebuke').summary).toContain('多名队长');
  expect(hint('muerta', 'revenant_charm').summary).toContain('唤魂');
  expect(hint('mirana', 'starcallers_sight').summary).toContain('持续施法');
});
