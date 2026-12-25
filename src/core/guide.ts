import type { BuildRoute, HeroLite } from '../types/schema';
import { shareBase } from './share';

/** A session choice is temporary. Only the tracking button changes the saved preference. */
export function chooseBuild(routes: BuildRoute[] | undefined, session?: string | null, tracked?: string | null) {
  return routes?.find(r => r.id === session) ?? routes?.find(r => r.id === tracked) ?? routes?.[0] ?? null;
}

export function guideUrl(routeId: string, from?: string) {
  const url = new URL(shareBase(from));
  url.searchParams.set('build', routeId);
  return url.href;
}

export function requestedGuide(from: string, heroes: Pick<HeroLite, 'id'>[]) {
  const url = new URL(from);
  if (url.hash.startsWith('#c=') || !url.searchParams.has('build')) return null;
  const id = url.searchParams.get('build') ?? '';
  const hero = id.split('__')[0];
  if (id.length > 96 || !/^[a-z0-9_]+__[a-z0-9_-]+$/.test(id) ||
      !heroes.some(h => h.id === hero) || url.searchParams.getAll('build').length !== 1) return false;
  return { hero, id };
}
