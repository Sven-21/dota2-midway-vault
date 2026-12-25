import type { CatalogLite, ItemIdMap, OpenDotaProfile, OpenDotaSyncResult, SyncProgress } from '../types/schema';

export { parseDotaAccountId } from './accountId';

export function clearRecentMatchCache(): void { /* No requests or cached matches in the offline edition. */ }

export async function fetchPlayerSummary(_accountId32: string, _signal?: AbortSignal): Promise<OpenDotaProfile> {
  throw new Error('离线 HTML 中不可同步 OpenDota');
}

export async function syncPlayerMidway(
  _accountId32: string,
  _catalog: CatalogLite,
  _idMap: ItemIdMap,
  _opts?: { profile?: OpenDotaProfile; signal?: AbortSignal; onProgress?: (progress: SyncProgress) => void },
): Promise<OpenDotaSyncResult> {
  return {
    status: 'network_error', profile: null, matchesScanned: 0, newClearedHeroes: [], inferredOwnedHeroes: [],
    newAntiques: [], recentMatches: [], lastSuccessAt: null,
  };
}
