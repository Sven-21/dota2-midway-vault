import { afterEach, describe, expect, it, vi } from 'vitest';
import { compareDecks, decodeShareCode, encodeShareCode } from '../src/core/bitset';
import { getSpriteStyle, loadAliases, loadCatalogLite } from '../src/core/catalog';
import { recommendNextHeroes } from '../src/core/recommender';
import { createSearchIndex } from '../src/core/search';
import { aliases, catalog, save } from './fixtures';

afterEach(() => {
  delete window.__MIDWAY_INLINE_BUNDLE__;
  vi.unstubAllGlobals();
});

describe('54 字符分享码', () => {
  it('穿过每个位段和最后一位，无需访问存档', () => {
    const state = Object.freeze(save({
      ownedHeroes: [catalog.bitsetOrder.paidHeroes[21]], n5Heroes: ['snapfire', 'hero27'],
      antiques: ['antique0', 'antique25', 'low-antique'], souvenirs: ['relic0', 'relic183', 'extra-relic'],
      clearedHeroes: ['hero27'], nickname: '不会进入分享码', pins: ['x'],
    }));
    const code = encodeShareCode(state, catalog.bitsetOrder);
    expect(code).toMatch(/^[\w-]{54}$/);
    expect(decodeShareCode('https://example.test/vault/#c=' + code, catalog.bitsetOrder)).toEqual({
      version: 1, ownedHeroes: state.ownedHeroes, n5Heroes: state.n5Heroes,
      antiques: ['antique0', 'antique25'], souvenirs: ['relic0', 'relic183'], clearedHeroes: ['hero27'],
    });
    expect(encodeShareCode(save(), catalog.bitsetOrder)).toBe('AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACqxA');
    expect(decodeShareCode(code.slice(0, 22) + (code[22] === 'A' ? 'B' : 'A') + code.slice(23), catalog.bitsetOrder)).toHaveProperty('error');
    expect(decodeShareCode(code.slice(0, -1) + 'B', catalog.bitsetOrder)).toHaveProperty('error');
  });

  it('使用按位差集求对卡和可用英雄覆盖', () => {
    const mine = save({ antiques: ['antique0'], souvenirs: ['relic0', 'relic2'] });
    const theirs = { version: 1 as const, ownedHeroes: [], n5Heroes: [], clearedHeroes: [],
      antiques: ['antique1'], souvenirs: ['relic1', 'relic2'] };
    const result = compareDecks(mine, theirs, catalog);
    expect(result.onlyMine.souvenirs).toEqual(['relic0']);
    expect(result.onlyTheirs.antiques).toEqual(['antique1']);
    expect(result.bothMissing.souvenirs).not.toContain('relic2');
    expect(result.topCoopHeroes.map(hero => hero.heroId)).toEqual(['axe', 'snapfire']);
    expect(result.topCoopHeroes[0].antiques).toEqual(['antique2', 'antique3']);
  });
});

describe('目录与瞬搜', () => {
  it('覆盖中文英文拼音黑话和效果别名，整库单次搜索低于 50ms', () => {
    const index = createSearchIndex(catalog, aliases);
    for (const term of ['电炎绝手', 'SNAP FIRE', 'dyjs', 'diànyánjuéshǒu', '奶奶']) {
      expect(index.search(term)[0]?.id).toBe('snapfire');
    }
    expect(index.search('奶奶')[0]?.matchReason).toContain('别名');
    const start = performance.now();
    const results = index.search('ＣＲＩＴ');
    expect(performance.now() - start).toBeLessThan(50);
    expect(results[0]).toMatchObject({ id: 'relic0', matchReason: '效果词：暴击' });
    expect(index.search('回复', 3)).toHaveLength(3);
    expect(index.search('   ')).toEqual([]);
  });

  it('读取单文件数据与雪碧图时不触发 fetch，缺图使用占位样式', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    window.__MIDWAY_INLINE_BUNDLE__ = { data: { 'catalog-lite.json': catalog }, sprites: {} };
    await expect(loadCatalogLite()).resolves.toBe(catalog);
    await expect(loadAliases()).rejects.toThrow('aliases.json');
    expect(fetch).not.toHaveBeenCalled();
    const rect = catalog.heroes[0].sprite;
    expect(getSpriteStyle(rect, catalog.sheets).backgroundImage).toContain('gradient');
    window.__MIDWAY_INLINE_BUNDLE__.sprites['sprites/heroes.webp'] = 'data:image/webp;base64,AAAA';
    expect(getSpriteStyle(rect, catalog.sheets).backgroundImage).toContain('data:image/webp;base64,AAAA');
  });
});

describe('推荐公式', () => {
  it('主池按逆英雄数计分，古董奖励最多 1.5，N5 奖励 2', () => {
    const ranked = recommendNextHeroes(save(), catalog);
    expect(ranked[0]).toMatchObject({ heroId: 'snapfire', score: 5, needsN5: true });
    expect(ranked[0].missingSouvenirs).toEqual(['relic0', 'relic1']);
    expect(ranked[1]).toMatchObject({ heroId: 'axe', score: 4 });
    expect(recommendNextHeroes(save(), catalog, 31)).toHaveLength(9);
    const achieved = save({ antiques: catalog.bitsetOrder.achAntiques.slice(4), n5Heroes: ['snapfire'],
      souvenirs: ['relic1'], ownedHeroes: [catalog.bitsetOrder.paidHeroes[0]] });
    const next = recommendNextHeroes(achieved, catalog, 31);
    expect(next.find(hero => hero.heroId === 'snapfire')).toMatchObject({ score: 1 });
    expect(next).toHaveLength(10);
  });
});
