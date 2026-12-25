import { defaultAvailable } from './heroUnlock';
import type { CatalogLite, HeroRecommendation, SaveState } from '../types/schema';

export function recommendNextHeroes(state: SaveState, catalog: CatalogLite, topN = 3): HeroRecommendation[] {
  const owned = new Set(state.ownedHeroes);
  const n5 = new Set(state.n5Heroes);
  const souvenirs = new Set(state.souvenirs);
  const antiques = new Set(state.antiques);
  const heroCounts = new Map(catalog.souvenirs.map(item => [item.id, item.heroCount]));
  const achievementCount = catalog.antiques.filter(item => item.countsForAchievement && antiques.has(item.id)).length;

  return catalog.heroes.filter(hero => defaultAvailable(hero) || owned.has(hero.id)).map(hero => {
    const missingSouvenirs = [...new Set(hero.mainSouvenirs)]
      .filter(id => !souvenirs.has(id) && (heroCounts.get(id) ?? 0) > 0);
    const uncraftedAntiques = [...new Set(hero.antiques)].filter(id => !antiques.has(id));
    const needsN5 = !n5.has(hero.id);
    const souvenirScore = missingSouvenirs.reduce((score, id) => score + 1 / heroCounts.get(id)!, 0);
    const antiqueScore = achievementCount < 22 ? 0.5 * Math.min(3, uncraftedAntiques.length) : 0;
    const score = souvenirScore + antiqueScore + (needsN5 ? 2 : 0);
    const reasons: string[] = [];
    if (needsN5) reasons.push('尚未记录 N5 通关，+2 分');
    if (missingSouvenirs.length) reasons.push('主池缺 ' + missingSouvenirs.length + ' 件纪念品，按稀有度计 +' + Number(souvenirScore.toFixed(3)) + ' 分');
    if (antiqueScore) reasons.push('可补 ' + uncraftedAntiques.length + ' 件未制作古董，+' + antiqueScore + ' 分');
    if (!reasons.length) reasons.push('已覆盖此英雄的计分目标');
    return { heroId: hero.id, hero, score, missingSouvenirs, uncraftedAntiques, needsN5, reasons, reason: reasons.join('；') };
  }).sort((a, b) => b.score - a.score || a.heroId.localeCompare(b.heroId)).slice(0, Math.max(0, topN));
}
