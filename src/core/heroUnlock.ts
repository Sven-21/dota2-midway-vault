import type { HeroLite, Lang } from '../types/schema';

/** Only confirmed starters count automatically. Local ownership can extend beyond the v1 share slots. */
export function defaultAvailable(hero: Pick<HeroLite, 'unlock'>): boolean {
  return hero.unlock === 'free';
}

export function unlockLabel(hero: Pick<HeroLite, 'unlock' | 'unlockCost'>, lang: Lang): string {
  const en = lang === 'en';
  if (hero.unlock === 'free') return en ? 'Free hero' : '免费英雄';
  if (hero.unlock === 'unlisted') return en ? 'No price listed' : '未列齿轮价';
  const cost = hero.unlockCost == null ? (en ? 'Cogs' : '齿轮解锁')
    : hero.unlockCost + (en ? ' cogs' : ' 齿轮');
  return hero.unlock === 'story' ? (en ? 'Story + ' : '剧情 + ') + cost : cost;
}
