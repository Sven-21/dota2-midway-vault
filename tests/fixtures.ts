import type { AliasDictionary, CatalogLite, HeroLite, ItemIdMap, SaveState, SpriteRect } from '../src/types/schema';

const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => prefix + i);
const sprite: SpriteRect = { sheet: 'heroes', x: 0, y: 0, w: 64, h: 64 };
const heroIds = ['snapfire', 'axe', 'bex', ...ids('hero', 28)];
const antiqueIds = ids('antique', 26);
const souvenirIds = ids('relic', 184);
const makeHero = (id: string, index: number): HeroLite => ({
  id, name: id, nameEn: id, heroId: index + 10, npcName: 'npc_dota_hero_' + id, pinyin: id,
  attr: 'str', unlock: index < 9 ? 'free' : 'cogs', sprite,
  antiques: index < 2 ? ['antique0', 'antique1', 'antique2', 'antique3'] : [],
  mainSouvenirs: index === 0 ? ['relic0', 'relic1'] : index === 1 ? ['relic1'] : [],
  flexSouvenirs: ['relic2'], highRankGames: 42, highRankWins: 31,
});

const sheet = (file: string) => ({ file: 'sprites/' + file + '.webp', width: 64, height: 64 });
export const catalog: CatalogLite = {
  meta: {
    catalogVersion: 'test-v1', gameVersion: 'test', upstreamCommit: 'test',
    dataUpdated: '2026-12-25', achievementTarget: 22, disclaimer: '测试',
  },
  bitsetOrder: {
    version: 1, paidHeroes: heroIds.slice(9), n5Heroes: heroIds,
    achAntiques: antiqueIds, poolSouvenirs: souvenirIds, clearedHeroes: heroIds,
  },
  sheets: { heroes: sheet('heroes'), antiques: sheet('antiques'), souvenirs: sheet('souvenirs'), items: sheet('items') },
  heroes: heroIds.map(makeHero),
  antiques: [...antiqueIds, 'low-antique'].map((id, i) => ({
    id, name: id, nameEn: id, pinyin: id, tier: i === 26 ? 'low' : 'pool', countsForAchievement: i < 26,
    totalCost: 40, scrollCost: 10, sprite, heroes: heroIds.slice(0, 2), numericId: 4000 + i,
  })),
  souvenirs: [...souvenirIds, 'extra-relic'].map((id, i) => ({
    id, name: i === 0 ? '双重火花' : id, nameEn: id, pinyin: id, inPool: i < 184,
    heroCount: i === 0 ? 1 : 2, keywords: i === 0 ? '每次攻击有概率造成暴击伤害' : '回复生命',
    cost: 0, sprite, mainHeroes: heroIds.slice(0, 2), flexHeroes: [],
  })),
};
Object.assign(catalog.heroes[0], { name: '电炎绝手', nameEn: 'Snapfire', pinyin: 'dyjs dianyanjueshou' });
Object.assign(catalog.heroes[1], { name: '斧王', nameEn: 'Axe', pinyin: 'fw fuwang' });

export const aliases: AliasDictionary = {
  version: 'fixture', heroes: { snapfire: ['奶奶', '饼干奶奶'], axe: ['斧头'] },
  antiques: {}, souvenirs: { relic0: ['火花'] }, effects: { 暴击: ['crit', '爆击'] },
};

export const itemMap: ItemIdMap = {
  version: catalog.meta.catalogVersion, upstreamCommit: catalog.meta.upstreamCommit,
  byNumericId: Object.fromEntries(catalog.antiques.map(entry => [
    String(entry.numericId), {
      numericId: entry.numericId!, internalName: entry.id, stableId: entry.id, kind: 'antique',
      countsForAchievement: entry.countsForAchievement,
    },
  ])),
};

export function save(patch: Partial<SaveState> = {}): SaveState {
  return {
    version: 1, profileId: 'local', seasonId: 'midway', revision: 0, nickname: '',
    ownedHeroes: [], n5Heroes: [], clearedHeroes: [], antiques: [], souvenirs: [], pins: [],
    updatedAt: '', evidence: {}, ...patch,
  };
}
