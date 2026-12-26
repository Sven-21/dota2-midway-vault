import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  checkUpstreamFreshness,
  computeDataAgeDays,
  type SourceManifestData,
  type UpstreamCheckItem,
} from '../core/freshness';
import type { CatalogLite, Lang } from '../types/schema';

export interface DataFreshnessModalProps {
  open: boolean;
  onClose: () => void;
  lang?: Lang;
  catalog: CatalogLite;
  manifest: SourceManifestData | null;
}

const DEFAULT_SOURCES: ReadonlyArray<{
  name: string;
  repo?: string;
  license: string;
  noteZh: string;
  noteEn: string;
  url: string;
}> = [
  {
    name: 'SteamDatabase/GameTracking-Dota2',
    repo: 'SteamDatabase/GameTracking-Dota2',
    license: 'Valve Game Files',
    noteZh: '核对活动名单、齿轮价格、剧情条件与装备配方',
    noteEn: 'Roster, cog prices, story gates and recipes from tracked game files',
    url: 'https://github.com/SteamTracking/GameTracking-Dota2',
  },
  {
    name: 'Valve Dota 2 Official Datafeed',
    license: 'Valve Official Public API',
    noteZh: '简体中文名称与物品编号',
    noteEn: 'Localized names and item IDs',
    url: 'https://www.dota2.com/datafeed/herolist?language=schinese',
  },
  {
    name: 'odota/dotaconstants',
    repo: 'odota/dotaconstants',
    license: 'MIT',
    noteZh: '物品编号与属性映射',
    noteEn: 'Item IDs and attribute mapping',
    url: 'https://github.com/odota/dotaconstants',
  },
  {
    name: 'ImBIOS/midway-of-madness',
    repo: 'ImBIOS/midway-of-madness',
    license: 'MIT (repository code)',
    noteZh: '12 月 15 日历史快照，约 500 万个对局编号的跨度，含 2,883,245 场活动样本',
    noteEn: '15 Dec snapshot with 2,883,245 event runs across a window of 5M match IDs',
    url: 'https://github.com/ImBIOS/midway-of-madness',
  },
  {
    name: 'JOA0O/midway-of-madness',
    repo: 'JOA0O/midway-of-madness',
    license: 'MIT',
    noteZh: '20 位英雄的搭配参考。强化仅关联已核实的纪念品',
    noteEn: 'Community builds for 20 heroes. Only verified souvenir affixes are linked.',
    url: 'https://github.com/JOA0O/midway-of-madness',
  },
];

function shortLicense(license: string): string {
  const lower = license.toLowerCase();
  if (lower === 'mit') return 'MIT';
  if (lower.includes('game files')) return 'Valve Game Files';
  if (lower.includes('datafeed') || lower.includes('official public endpoint')) return 'Valve Official';
  return license;
}

function shortSha(sha?: string): string {
  return sha ? sha.slice(0, 7) : '—';
}

function statusLabel(status: UpstreamCheckItem['status'], isEn: boolean): string {
  switch (status) {
    case 'up_to_date':
      return isEn ? 'Up to date' : '已是最新';
    case 'update_available':
      return isEn ? 'New commit' : '发现上游新提交';
    case 'checking':
      return isEn ? 'Checking…' : '检查中…';
    case 'offline_or_blocked':
    default:
      return isEn ? 'Offline / limited' : '离线或受限';
  }
}

export function DataFreshnessModal({
  open,
  onClose,
  lang = 'zh',
  catalog,
  manifest,
}: DataFreshnessModalProps): JSX.Element | null {
  const isEn = lang === 'en';
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [items, setItems] = useState<UpstreamCheckItem[] | null>(null);
  const [hostedVersionChanged, setHostedVersionChanged] = useState(false);

  const gameVersion = manifest?.gameVersion ?? catalog.meta.gameVersion;
  const catalogVersion = manifest?.catalogVersion ?? catalog.meta.catalogVersion;
  const dataUpdated = manifest?.dataUpdated ?? catalog.meta.dataUpdated;
  const ageDays = useMemo(() => computeDataAgeDays(dataUpdated), [dataUpdated]);
  const isFresh = ageDays !== null ? ageDays <= 7 : true;

  const sourceRows = useMemo(() => {
    const manifestSources = manifest?.sources ?? [];
    return DEFAULT_SOURCES.map(def => {
      const hit = manifestSources.find(s =>
        (def.repo && s.repo?.toLowerCase() === def.repo.toLowerCase())
        || s.name.toLowerCase().includes(def.name.split('/')[0].toLowerCase()),
      );
      const commit = hit?.commit ?? (def.repo === 'SteamDatabase/GameTracking-Dota2'
        ? (manifest?.upstreamCommit ?? catalog.meta.upstreamCommit) : undefined);
      return {
        name: def.name,
        repo: def.repo,
        license: hit?.license ?? def.license,
        commit,
        note: isEn ? def.noteEn : def.noteZh,
        url: def.repo && commit && /^[0-9a-f]{40}$/i.test(commit) ? def.url + '/tree/' + commit : def.url,
      };
    });
  }, [manifest, catalog.meta.upstreamCommit, isEn]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setChecking(false);
      return;
    }
    closeBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [open]);

  const handleCheck = async () => {
    if (checking || window.__MIDWAY_INLINE_BUNDLE__) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setChecking(true);
    setItems(sourceRows.flatMap(source => source.repo ? [{
      id: source.repo, name: source.name, repo: source.repo,
      pinnedCommit: source.commit ?? '', status: 'checking' as const,
    }] : []));

    const result = await checkUpstreamFreshness(manifest, controller.signal);
    if (controller.signal.aborted) return;
    setItems(result.items);
    setCheckedAt(result.checkedAt);
    setHostedVersionChanged(result.hostedVersionChanged);
    setChecking(false);
  };

  if (!open) return null;

  const isOfflineSingle = typeof window !== 'undefined' && Boolean(window.__MIDWAY_INLINE_BUNDLE__);

  return (
    <div
      class="mv-modal-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1250,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        backgroundColor: 'rgba(10, 8, 6, 0.84)',
        boxSizing: 'border-box',
      }}
    >
      <div
        class="mv-modal mv-freshness-modal"
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Data Sources & Freshness' : '数据溯源与实时查新'}
        style={{
          width: '100%',
          maxWidth: '580px',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--cabinet, #1c1814)',
          border: '1px solid var(--brass-line, #6d5836)',
          borderRadius: '10px',
          boxShadow: 'inset 0 1px 0 rgba(241, 230, 207, 0.08), 0 24px 64px rgba(0, 0, 0, 0.65)',
          color: 'var(--ivory, #f5ecda)',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        <div
          class="mv-modal-head"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '13px 18px',
            borderBottom: '1px solid var(--brass-line, #4b3d27)',
            backgroundColor: 'var(--ebony, #13100d)',
            flexShrink: 0,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: '16px',
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: 'var(--brass, #d4b16a)',
            }}
          >
            {isEn ? 'Data Sources & Freshness' : '数据溯源与实时查新'}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            class="mv-modal-close"
            onClick={onClose}
            aria-label={isEn ? 'Close' : '关闭'}
            style={{
              border: '1px solid var(--brass-line, #5e4b2e)',
              background: 'rgba(201, 164, 92, 0.08)',
              color: 'var(--dust, #cebfa4)',
              borderRadius: '5px',
              padding: '3px 10px',
              fontSize: '12px',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Esc
          </button>
        </div>

        <div
          class="mv-freshness-body"
          style={{
            padding: '16px 18px 18px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div
            class="mv-freshness-summary"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <span class="mv-freshness-pill">
              <span class={`mv-freshness-dot ${isFresh ? 'is-fresh' : 'is-stale'}`} aria-hidden="true" />
              <span>
                {isEn
                  ? `Build ${gameVersion} · v${catalogVersion} · Updated ${dataUpdated}`
                  : `客户端 ${gameVersion} · 数据版 ${catalogVersion} · 更新于 ${dataUpdated}`}
                {ageDays !== null && (isEn ? ` (${ageDays}d ago)` : `（${ageDays === 0 ? '今日' : `${ageDays} 天前`}）`)}
              </span>
            </span>

            <button
              type="button"
              class="mv-btn mv-btn-brass"
              disabled={checking || isOfflineSingle}
              onClick={() => {
                void handleCheck();
              }}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: checking ? 'wait' : 'pointer',
                flexShrink: 0,
              }}
            >
              {checking
                ? (isEn ? 'Checking…' : '正在探测上游…')
                : (isEn ? 'Check GitHub' : '检查上游更新 · GitHub')}
            </button>
          </div>

          {hostedVersionChanged && (
            <div
              class="mv-freshness-alert"
              role="status"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(110, 231, 183, 0.45)',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                fontSize: '13px',
              }}
            >
              <span>
                {isEn
                  ? 'A newer hosted dataset version is available.'
                  : '发现站点新版本数据清单，刷新即可加载最新图鉴。'}
              </span>
              <button
                type="button"
                class="mv-btn mv-btn-wax"
                onClick={() => window.location.reload()}
              >
                {isEn ? 'Refresh Now' : '点击刷新'}
              </button>
            </div>
          )}

          {isOfflineSingle && (
            <p class="mv-freshness-note" style={{ margin: 0, fontSize: '12px', color: 'var(--dust, #cebfa4)', lineHeight: 1.55 }}>
              {isEn
                ? 'Offline edition. Use the web edition to check for updates.'
                : '离线版不请求 GitHub。如需查新，请打开网页版。'}
            </p>
          )}

          {items && (
            <section aria-label={isEn ? 'Live Upstream Status' : '上游仓库实时状态'}>
              <h3
                class="mv-freshness-section-title"
                style={{
                  margin: '0 0 8px',
                  fontSize: '13px',
                  fontWeight: 700,
                  color: 'var(--brass, #d4b16a)',
                  letterSpacing: '0.03em',
                }}
              >
                {isEn ? 'Upstream Repository Sync' : '上游仓库同步状态'}
                {checkedAt && (
                  <small style={{ fontWeight: 400, color: 'var(--dust, #cebfa4)', marginLeft: '6px' }}>
                    {isEn ? `Checked ${checkedAt.slice(11, 19)} UTC` : `检测时间 ${checkedAt.slice(11, 19)} UTC`}
                  </small>
                )}
              </h3>
              <ul class="mv-freshness-list" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {items.map(item => (
                  <li key={item.id} class="mv-freshness-row">
                    <div class="mv-freshness-meta" style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
                      <strong style={{ fontSize: '13px', color: 'var(--ivory, #f5ecda)' }}>{item.name}</strong>
                      <small style={{ fontSize: '12px', color: 'var(--dust, #cebfa4)' }}>
                        {isEn ? 'Pinned' : '锁定'} <code>{shortSha(item.pinnedCommit)}</code>
                        {item.latestCommit && (
                          <>
                            {' → '}
                            {isEn ? 'Latest' : '最新'} <code>{shortSha(item.latestCommit)}</code>
                          </>
                        )}
                        {item.latestDate && ` · ${item.latestDate.slice(0, 10)}`}
                      </small>
                      {item.detail && (
                        <small class="mv-freshness-detail" style={{ fontSize: '12px', color: 'var(--muted, #a1927a)' }}>
                          {item.detail}
                        </small>
                      )}
                    </div>
                    <span class={`mv-freshness-badge is-${item.status}`}>
                      {statusLabel(item.status, isEn)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label={isEn ? 'Data Sources' : '数据来源'}>
            <h3
              class="mv-freshness-section-title"
              style={{
                margin: '0 0 8px',
                fontSize: '13px',
                fontWeight: 700,
                color: 'var(--brass, #d4b16a)',
                letterSpacing: '0.03em',
              }}
            >
              {isEn ? 'Sources & rights' : '数据来源与权属'}
            </h3>
            <ul class="mv-freshness-list" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {sourceRows.map(source => (
                <li key={source.name} class="mv-freshness-row">
                  <div class="mv-freshness-meta" style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      style={{ color: 'var(--ivory, #f5ecda)', fontWeight: 600, fontSize: '13px', textDecorationColor: 'rgba(212, 177, 106, 0.5)' }}
                    >
                      {source.name}
                    </a>
                    <small style={{ fontSize: '12px', color: 'var(--dust, #cebfa4)' }}>{source.note}</small>
                    {source.commit && (
                      <small style={{ fontSize: '12px', color: 'var(--muted, #a1927a)' }}>
                        {isEn ? 'Locked SHA: ' : '锁定提交：'}
                        <code style={{ color: 'var(--brass, #f5c76b)' }}>{shortSha(source.commit)}</code>
                      </small>
                    )}
                  </div>
                  <span
                    class="mv-freshness-badge is-license"
                    title={source.license}
                    style={{
                      flexShrink: 0,
                      maxWidth: '150px',
                      whiteSpace: 'normal',
                      textAlign: 'center',
                      lineHeight: 1.3,
                    }}
                  >
                    {shortLicense(source.license)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <p
            class="mv-freshness-note"
            style={{
              margin: 0,
              padding: '10px 12px',
              borderRadius: '6px',
              backgroundColor: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(201, 164, 92, 0.16)',
              fontSize: '12px',
              color: 'var(--dust, #cebfa4)',
              lineHeight: 1.6,
            }}
          >
            {isEn
              ? 'Builds are editorial suggestions. New upstream commits can be unrelated. Catalog updates are reviewed before publication.'
              : '流派和出装顺序为编辑推荐。查新只比较上游仓库提交，更新可能与本活动无关。目录经核对后随版本发布。'}
          </p>
        </div>
      </div>
    </div>
  );
}
