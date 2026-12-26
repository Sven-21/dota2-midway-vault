import proof from './ids.json';
import type { CatalogLite, ItemIdMap } from '../types/schema';
// Fixed to the catalog's own client revision. Static definitions do not establish API coverage.
const activator = 'item_dark_carnival_souvenir_activator';
export const marker = proof.entries[activator][0];
const byName = new Map(Object.entries(proof.entries).map(([k, row]) => [k, row[0]]));
export const relicByN = new Map(
  [...byName].filter(([k]) => k.startsWith('item_dark_carnival_relic_')).map(([k, n]) => [n, k])
);
export const relicByKey = new Map([...relicByN.values()].map((id) => [id.slice(5), id]));
// Only the fresh result of a complete catalog and ID agreement can use these aliases.
const reviewed = new WeakMap<ItemIdMap, string>();
export const hasProof = (map: ItemIdMap) =>
  map.upstreamCommit === proof.revision && reviewed.get(map) === map.version;
export function augmentIndex(map: ItemIdMap, cat: CatalogLite): ItemIdMap {
  if (
    map.upstreamCommit !== proof.revision ||
    cat.meta.upstreamCommit !== proof.revision ||
    map.version !== cat.meta.catalogVersion
  )
    return map;
  if (cat.antiques.some((a) => a.numericId !== undefined && a.numericId !== byName.get(a.id))) return map;
  if (
    cat.antiques.length !== 31 ||
    cat.souvenirs.length !== 186 ||
    ![...cat.antiques, ...cat.souvenirs].every((o) => byName.has(o.id))
  )
    return map;
  for (const [id, n] of byName) {
    const old = map.byNumericId[String(n)];
    if (old && (old.stableId !== id || old.numericId !== n)) return map;
  }
  for (const old of Object.values(map.byNumericId)) {
    const n = byName.get(old.stableId) ?? byName.get(old.internalName);
    if (n != null && n !== old.numericId) return map;
  }
  const byNumericId = { ...map.byNumericId };
  for (const a of cat.antiques) {
    const n = byName.get(a.id);
    if (!n) continue;
    if (Object.hasOwn(byNumericId, String(n))) {
      if (byNumericId[String(n)].stableId !== a.id) return map;
      continue;
    }
    byNumericId[String(n)] = {
      kind: 'antique',
      stableId: a.id,
      numericId: n,
      internalName: a.id,
      countsForAchievement: a.countsForAchievement,
    };
  }
  const result = { ...map, byNumericId };
  reviewed.set(result, cat.meta.catalogVersion);
  return result;
}
