import type { BuildSlot, CatalogFull, CatalogLite, SpriteRect } from '../types/schema';
import type { Stage } from './model';
export type GuideResult = {
  kind: 'guide';
  id: string;
  name: string;
  meta: string;
  hero: string;
  route: string;
  stage: Stage;
  sprite?: SpriteRect;
  slot?: BuildSlot;
  matchReason: string;
};
const compact = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·'’-]+/g, '');
const alias: Record<string, string[]> = {
  item_blink: ['跳刀', '跳匕首'],
  item_overwhelming_blink: ['力量跳', '大跳刀', '红跳'],
  item_greater_crit: ['大炮', '代达罗斯'],
  item_lesser_crit: ['小炮'],
  item_black_king_bar: ['bkb', '黑皇'],
  item_bfury: ['狂战', 'battlefury'],
};
export function guideHits(
  input: string,
  cat: CatalogLite,
  full: CatalogFull | null | undefined,
  current: string | undefined,
  english: boolean
) {
  const q = compact(input);
  if (!full || q.length < 2 || q.length > 140) return [] as GuideResult[];
  const matches = (...words: (string | undefined)[]) => words.some((word) => word && compact(word).includes(q));
  const label = (o: { name: string; nameEn: string }) => (english && o.nameEn ? o.nameEn : o.name);
  const list: GuideResult[] = [];
  const antiques = new Map(cat.antiques.map((a) => [a.id, a]));
  for (const h of cat.heroes.slice().sort((a, b) => Number(b.id === current) - Number(a.id === current))) {
    for (const r of full.heroDetails[h.id]?.buildRoutes ?? []) {
      if (matches(r.name, r.nameEn, r.tagline, r.taglineEn))
        list.push({
          kind: 'guide',
          id: r.id,
          name: label(h) + ' · ' + label(r),
          hero: h.id,
          route: r.id,
          stage: 'early',
          sprite: h.sprite,
          meta: english ? r.taglineEn : r.tagline,
          matchReason: english ? 'Build' : '流派',
        });
      for (const stage of ['early', 'antiques', 'late'] as Stage[]) {
        r.stages[stage].forEach((slot, i) => {
          const o = antiques.get(slot.id) ?? full.items[slot.id] ?? full.components[slot.id];
          if (!o || !matches(o.name, o.nameEn, slot.note, slot.noteEn, ...(alias[slot.id] ?? []))) return;
          const phase = english
            ? { early: 'Early', antiques: 'Antiques', late: 'Late' }[stage]
            : { early: '前期', antiques: '古董', late: '后期' }[stage];
          list.push({
            kind: 'guide',
            id: r.id + ':' + stage + i,
            hero: h.id,
            route: r.id,
            stage,
            slot,
            sprite: o.sprite,
            name: label(o),
            meta: [label(h), label(r), english ? slot.noteEn || slot.note : slot.note]
              .filter(Boolean)
              .join(' · '),
            matchReason: phase,
          });
        });
      }
    }
  }
  return list.slice(0, 24);
}
