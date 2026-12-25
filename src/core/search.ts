import type { AliasDictionary, CatalogLite, SearchHit, SearchIndex } from '../types/schema';

type IndexedField = { value: string; label: string; weight: number };

const normalize = (value: string) => value.normalize('NFKD').toLowerCase()
  .replace(/(?<=[a-z])\p{M}+/gu, '')
  .replace(/[\s_·.'’\-]+/gu, '');

export function createSearchIndex(catalog: CatalogLite, aliases: AliasDictionary): SearchIndex {
  const effects = Object.entries(aliases.effects).map(([tag, list]) => ({
    tag: normalize(tag),
    display: tag,
    synonyms: list.map(normalize).filter(Boolean),
  }));
  const records = ([
    ['hero', catalog.heroes, aliases.heroes],
    ['antique', catalog.antiques, aliases.antiques],
    ['souvenir', catalog.souvenirs, aliases.souvenirs],
  ] as const).flatMap(([kind, entries, dictionary]) => entries.map(entry => {
    const fields: IndexedField[] = [];
    const add = (value: string, label: string, weight: number) => {
      const normalized = normalize(value);
      if (normalized) fields.push({ value: normalized, label, weight });
    };
    add(entry.name, '中文名', 100);
    add(entry.nameEn, '英文名', 94);
    add(entry.id, '图鉴编号', 55);
    add(entry.pinyin, '拼音', 85);
    for (const word of entry.pinyin.split(/[\s,/]+/)) add(word, '拼音', 86);
    for (const alias of dictionary[entry.id] ?? []) add(alias, '别名：' + alias, 90);
    if ('keywords' in entry) {
      add(entry.keywords, '效果描述', 38);
      const keywords = normalize(entry.keywords);
      for (const effect of effects) {
        if (!effect.tag || ![effect.tag, ...effect.synonyms].some(word => keywords.includes(word))) continue;
        for (const word of [effect.tag, ...effect.synonyms]) add(word, '效果词：' + effect.display, 58);
      }
    }
    return { kind, id: entry.id, name: entry.name, fields };
  }));

  return {
    search(query, limit = 30) {
      const normalized = normalize(query.trim());
      if (!normalized || limit <= 0) return [];
      const words = query.trim().split(/\s+/).map(normalize).filter(Boolean);
      const results: SearchHit[] = [];
      for (const { kind, id, name, fields } of records) {
        let best: SearchHit | undefined;
        for (const field of fields) {
          const position = field.value.indexOf(normalized);
          if (position === -1 && (words.length < 2 || !words.every(word => field.value.includes(word)))) continue;
          const score = field.weight + (field.value === normalized ? 25 : position === 0 ? 12 : 0);
          if (!best || score > best.score) best = { kind, id, name, score, matchReason: field.label };
        }
        if (best) results.push(best);
      }
      return results.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
    },
  };
}
