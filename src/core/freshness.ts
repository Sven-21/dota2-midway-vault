export interface SourceManifestData {
  catalogVersion?: string;
  gameVersion?: string;
  dataUpdated?: string;
  upstreamCommit?: string;
  generatedAt?: string;
  sources?: Array<{
    name: string;
    repo?: string;
    commit?: string;
    license?: string;
    note?: string;
    url?: string;
  }>;
}

export interface UpstreamCheckItem {
  id: string;
  name: string;
  repo: string;
  pinnedCommit: string;
  latestCommit?: string;
  latestDate?: string;
  status: 'up_to_date' | 'update_available' | 'offline_or_blocked' | 'checking';
  detail?: string;
}

const KNOWN_REPOS: ReadonlyArray<{ id: string; name: string; repo: string }> = [
  {
    id: 'gametracking',
    name: 'GameTracking-Dota2',
    repo: 'SteamDatabase/GameTracking-Dota2',
  },
  {
    id: 'odota',
    name: 'odota/dotaconstants',
    repo: 'odota/dotaconstants',
  },
  {
    id: 'imbios',
    name: 'ImBIOS/midway-of-madness',
    repo: 'ImBIOS/midway-of-madness',
  },
  {
    id: 'joa0o',
    name: 'JOA0O/midway-of-madness',
    repo: 'JOA0O/midway-of-madness',
  },
];

const TIMEOUT_MS = 6000;

interface RawSourceEntry {
  name?: string;
  repo?: string;
  commit?: string;
  commitSha?: string;
  license?: string;
  note?: string;
  notes?: string;
  url?: string;
}

interface RawManifest {
  catalogVersion?: string;
  gameVersion?: string;
  dataUpdated?: string;
  upstreamCommit?: string;
  generatedAt?: string;
  sources?: RawSourceEntry[];
}

function isSingleFileRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(import.meta.env.MIDWAY_SINGLEFILE || window.__MIDWAY_INLINE_BUNDLE__);
}

function normalizeManifest(raw: RawManifest | null | undefined): SourceManifestData | null {
  if (!raw || typeof raw !== 'object') return null;

  const sources = Array.isArray(raw.sources)
    ? raw.sources
        .filter((s): s is RawSourceEntry => Boolean(s && typeof s === 'object' && s.name))
        .map(s => {
          const name = String(s.name);
          const inferredRepo = KNOWN_REPOS.find(r =>
            name.toLowerCase().includes(r.repo.toLowerCase()),
          )?.repo;
          return {
            name,
            repo: s.repo ?? inferredRepo,
            commit: s.commit ?? s.commitSha,
            license: s.license,
            note: s.note ?? s.notes,
            url: s.url,
          };
        })
    : undefined;

  const gtSource = sources?.find(s => s.repo === 'SteamDatabase/GameTracking-Dota2');
  const dataUpdated = raw.dataUpdated ?? (raw.generatedAt ? raw.generatedAt.slice(0, 10) : undefined);

  return {
    catalogVersion: raw.catalogVersion,
    gameVersion: raw.gameVersion,
    dataUpdated,
    upstreamCommit: raw.upstreamCommit ?? gtSource?.commit,
    generatedAt: raw.generatedAt,
    sources,
  };
}

async function gunzipManifest(base64: string): Promise<RawManifest | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    return JSON.parse(text) as RawManifest;
  } catch {
    return null;
  }
}

function manifestUrl(cacheBust = false): string {
  const base = (import.meta.env.BASE_URL || './') + 'data/source_manifest.json';
  return cacheBust ? `${base}?t=${Date.now()}` : base;
}

/**
 * 读取本地数据溯源清单（兼容 Web fetch 与离线单文件 __MIDWAY_INLINE_BUNDLE__）。
 * 失败时优雅返回 null，不抛出未捕获异常。
 */
export async function loadSourceManifest(): Promise<SourceManifestData | null> {
  try {
    const bundle = typeof window === 'undefined' ? undefined : window.__MIDWAY_INLINE_BUNDLE__;
    if (bundle) {
      const raw = (bundle.data?.['source_manifest.json'] ?? bundle.data?.['data/source_manifest.json']) as
        | RawManifest
        | undefined;
      if (raw) return normalizeManifest(raw);
      const gz = bundle.dataGzip?.['source_manifest.json'] ?? bundle.dataGzip?.['data/source_manifest.json'];
      if (gz) return normalizeManifest(await gunzipManifest(gz));
      return null;
    }

    if (typeof fetch !== 'function') return null;
    const response = await fetch(manifestUrl(false), { credentials: 'omit' });
    if (!response.ok) return null;
    const json = (await response.json()) as RawManifest;
    return normalizeManifest(json);
  } catch {
    return null;
  }
}

/**
 * 计算距今的数据陈旧天数（0 = 当天更新）；日期无效时返回 null。
 */
export function computeDataAgeDays(dateStr?: string): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed.length === 10 ? `${trimmed}T00:00:00Z` : trimmed);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
}

function createTimedSignal(parent?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onParentAbort = () => controller.abort();
  if (parent) {
    if (parent.aborted) {
      controller.abort();
    } else {
      parent.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  const cleanup = () => {
    globalThis.clearTimeout(timer);
    if (parent) parent.removeEventListener('abort', onParentAbort);
  };
  return { signal: controller.signal, cleanup };
}

function findPinnedCommit(manifest: SourceManifestData | null, repo: string): string {
  const lower = repo.toLowerCase();
  const hit = manifest?.sources?.find(
    s => s.repo?.toLowerCase() === lower || s.name.toLowerCase().includes(lower),
  );
  if (hit?.commit) return hit.commit;
  if (lower === 'steamdatabase/gametracking-dota2' && manifest?.upstreamCommit) {
    return manifest.upstreamCommit;
  }
  return '';
}

function commitsMatch(pinned: string, latest: string): boolean {
  if (!pinned || !latest) return false;
  const a = pinned.toLowerCase();
  const b = latest.toLowerCase();
  return a === b || a.startsWith(b) || b.startsWith(a);
}

async function checkSingleRepo(
  entry: { id: string; name: string; repo: string },
  pinnedCommit: string,
  parentSignal?: AbortSignal,
): Promise<UpstreamCheckItem> {
  if (typeof fetch !== 'function') {
    return {
      id: entry.id,
      name: entry.name,
      repo: entry.repo,
      pinnedCommit,
      status: 'offline_or_blocked',
      detail: '当前环境不支持网络请求',
    };
  }

  const { signal, cleanup } = createTimedSignal(parentSignal);
  try {
    const repo = entry.repo === 'SteamDatabase/GameTracking-Dota2' ? 'SteamTracking/GameTracking-Dota2' : entry.repo;
    const response = await fetch(`https://api.github.com/repos/${repo}/commits?per_page=1`, {
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    });

    if (response.status === 403 || response.status === 429) {
      return {
        id: entry.id,
        name: entry.name,
        repo: entry.repo,
        pinnedCommit,
        status: 'offline_or_blocked',
        detail: `GitHub 匿名限流（HTTP ${response.status}），请稍后再试`,
      };
    }

    if (!response.ok) {
      return {
        id: entry.id,
        name: entry.name,
        repo: entry.repo,
        pinnedCommit,
        status: 'offline_or_blocked',
        detail: `探测失败（HTTP ${response.status}）`,
      };
    }

    const data = (await response.json()) as Array<{
      sha?: string;
      commit?: { committer?: { date?: string }; author?: { date?: string } };
    }>;
    const latest = Array.isArray(data) ? data[0] : undefined;
    const latestCommit = latest?.sha ?? '';
    const latestDate = latest?.commit?.committer?.date ?? latest?.commit?.author?.date;

    if (!latestCommit) {
      return {
        id: entry.id,
        name: entry.name,
        repo: entry.repo,
        pinnedCommit,
        status: 'offline_or_blocked',
        detail: '返回数据为空',
      };
    }

    if (!pinnedCommit) {
      return {
        id: entry.id,
        name: entry.name,
        repo: entry.repo,
        pinnedCommit,
        latestCommit,
        latestDate,
        status: 'update_available',
        detail: '本地未记录基线 SHA，请核对上游版本',
      };
    }

    const matched = commitsMatch(pinnedCommit, latestCommit);
    return {
      id: entry.id,
      name: entry.name,
      repo: entry.repo,
      pinnedCommit,
      latestCommit,
      latestDate,
      status: matched ? 'up_to_date' : 'update_available',
      detail: matched ? '与本地锁定提交一致' : '发现上游新提交，可待每日同步或手动更新',
    };
  } catch {
    return {
      id: entry.id,
      name: entry.name,
      repo: entry.repo,
      pinnedCommit,
      status: 'offline_or_blocked',
      detail: parentSignal?.aborted
        ? '检查已取消'
        : isSingleFileRuntime()
          ? '离线单文件或网络受限，无法连接 GitHub'
          : '离线或网络超时（6 秒），无法访问 GitHub',
    };
  } finally {
    cleanup();
  }
}

async function checkHostedManifestChanged(
  localManifest: SourceManifestData | null,
  parentSignal?: AbortSignal,
): Promise<boolean> {
  if (isSingleFileRuntime() || typeof fetch !== 'function') return false;
  const { signal, cleanup } = createTimedSignal(parentSignal);
  try {
    const response = await fetch(manifestUrl(true), {
      credentials: 'omit',
      cache: 'no-store',
      signal,
    });
    if (!response.ok) return false;
    const remote = normalizeManifest((await response.json()) as RawManifest);
    if (!remote) return false;
    if (!localManifest) return false;
    const verChanged = Boolean(
      remote.catalogVersion
      && localManifest.catalogVersion
      && remote.catalogVersion !== localManifest.catalogVersion,
    );
    const genChanged = Boolean(
      remote.generatedAt
      && localManifest.generatedAt
      && remote.generatedAt !== localManifest.generatedAt,
    );
    return verChanged || genChanged;
  } catch {
    return false;
  } finally {
    cleanup();
  }
}

/**
 * 匿名只读探测 3 大上游仓库最新提交 SHA，以及 Web 在线模式下站点清单是否更新。
 * 断网、限流或离线单文件环境均优雅降级为 offline_or_blocked，绝不抛错。
 */
export async function checkUpstreamFreshness(
  manifest: SourceManifestData | null,
  signal?: AbortSignal,
): Promise<{ checkedAt: string; items: UpstreamCheckItem[]; hostedVersionChanged: boolean }> {
  const [items, hostedVersionChanged] = await Promise.all([
    Promise.all(
      KNOWN_REPOS.map(entry => checkSingleRepo(entry, findPinnedCommit(manifest, entry.repo), signal)),
    ),
    checkHostedManifestChanged(manifest, signal),
  ]);

  return {
    checkedAt: new Date().toISOString(),
    items,
    hostedVersionChanged,
  };
}
