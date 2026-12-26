import {Personal} from '../companion/Personal';
import {personalRows} from '../companion/evidence';
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getSpriteStyle } from '../core/catalog';
import { pickName } from '../core/i18n';
import { clearRecentMatchCache, fetchPlayerSummary, parseDotaAccountId, syncPlayerMidway } from '../core/openDota';
import type {
  BatchSavePatch,
  CatalogLite,
  HeroRecommendation,
  ItemIdMap,
  Lang,
  OpenDotaProfile,
  OpenDotaSyncResult,
  SaveState,
  SyncProgress,
} from '../types/schema';

export interface OpenDotaModalProps {
  fullCatalog?: import('../types/schema').CatalogFull | null;
  focusHero?: string;
  open: boolean;
  lang?: Lang;
  onClose: () => void;
  catalog: CatalogLite;
  itemIdMap: ItemIdMap | null;
  state: SaveState;
  recommendations: HeroRecommendation[];
  temporary?: boolean;
  onCommitSync: (patch: BatchSavePatch, label: string) => Promise<{ batchId: string; addedCount: number }>;
  onSelectHero: (heroId: string) => void;
}

type Step = 'input' | 'confirm' | 'syncing' | 'review' | 'error' | 'done';

function formatMatchDate(timestamp: number | undefined, lang: Lang): string {
  if (!timestamp || !Number.isFinite(timestamp)) return lang === 'en' ? 'Unknown date' : '日期未知';
  const d = new Date(timestamp * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getSyncErrorCopy(status: OpenDotaSyncResult['status'], lang: Lang): {
  title: string;
  detail: string;
  tip: string;
} {
  if (lang === 'en') {
    switch (status) {
      case 'private_profile':
        return {
          title: 'Cannot read: match history is private',
          detail: 'This account may not have "Expose Public Match Data" enabled in Dota 2, or OpenDota has not indexed it yet.',
          tip: 'Enable Dota 2 Settings → Social → "Expose Public Match Data", play a match or wait a few minutes, and retry. Existing progress is untouched.',
        };
      case 'details_unavailable':
        return {
          title: 'Could not verify the event candidates',
          detail: 'Recent records matched the initial filter, but the details were missing or failed validation.',
          tip: 'Try again later. No progress changed.',
        };
      case 'no_midway_matches':
        return {
          title: 'No recent event candidates',
          detail: 'The recent list is limited and may not cover all your matches.',
          tip: 'Wait for OpenDota to parse recent matches or use Screenshot Scan instead. Existing progress is untouched.',
        };
      case 'rate_limited':
        return {
          title: 'OpenDota rate limit reached',
          detail: 'Request frequency triggered OpenDota public API rate limiting.',
          tip: 'Wait 30–60 seconds and retry. This tool connects directly to the public API with no relay server; existing progress is untouched.',
        };
      default:
        return {
          title: 'Network error, sync aborted safely',
          detail: 'Connection to OpenDota timed out or failed.',
          tip: 'Your local progress is untouched. Retry later or use local Screenshot Scan instead.',
        };
    }
  }
  switch (status) {
    case 'private_profile':
      return {
        title: '无法读取：比赛数据未公开',
        detail: '该账号可能未在 Dota 2 中开启「公开比赛数据」，或 OpenDota 尚未收录此账号。',
        tip: '请在 Dota 2 设置 → 社交 → 勾选「公开比赛数据」，打完一局或等待数分钟后重试。旧进度未做任何改动。',
      };
    case 'details_unavailable':
      return {
        title: '暂时无法确认这批活动对局',
        detail: '近期列表里有活动候选，但详情缺失，或时间、账号、队伍等信息未通过核对。',
        tip: '可以稍后重试。现有进度未改动。',
      };
    case 'no_midway_matches':
      return {
        title: '近期列表没有符合条件的活动候选',
        detail: '近期公开记录可能不完整，无法据此判断全部游玩历史。',
        tip: '如近期游玩的是其他模式或记录尚未同步，可稍后再试或改用截图识别。旧进度未做任何改动。',
      };
    case 'rate_limited':
      return {
        title: 'OpenDota 接口限流，请稍后重试',
        detail: '当前请求频率触发了 OpenDota 公共接口限流保护。',
        tip: '请等待约 30～60 秒后再点重试。本工具直连官方公共 API，无中转服务器；旧进度未做任何改动。',
      };
    default:
      return {
        title: '网络异常，本次同步已安全中止',
        detail: '连接 OpenDota 超时或网络中断（国内直连可能出现偶发波动）。',
        tip: '未改动你的任何旧进度，可放心重试；若持续超时，推荐使用「截图识别」纯本地入藏。',
      };
  }
}

export function OpenDotaModal(props: OpenDotaModalProps): JSX.Element | null {
  const {
    fullCatalog, focusHero,
    open,
    lang = 'zh',
    onClose,
    catalog,
    itemIdMap,
    state,
    recommendations,
    onCommitSync,
    onSelectHero,
  } = props;
  const isEn = lang === 'en';

  const [readOrders,setReadOrders]=useState(false);
  const [step, setStep] = useState<Step>('input');
  const [accountInput, setAccountInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [profile, setProfile] = useState<OpenDotaProfile | null>(null);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [retryCountdown, setRetryCountdown] = useState<number>(0);
  const [syncResult, setSyncResult] = useState<OpenDotaSyncResult | null>(null);
  const [selectedCleared, setSelectedCleared] = useState<string[]>([]);
  const [selectedAntiques, setSelectedAntiques] = useState<string[]>([]);
  const [committing, setCommitting] = useState(false);
  const [commitReceipt, setCommitReceipt] = useState<{ batchId: string; addedCount: number } | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const heroById = useMemo(() => new Map(catalog.heroes.map(h => [h.id, h])), [catalog.heroes]);
  const antiqueById = useMemo(() => new Map(catalog.antiques.map(a => [a.id, a])), [catalog.antiques]);

  const clearedSet = useMemo(() => new Set(state.clearedHeroes), [state.clearedHeroes]);
  const antiqueSet = useMemo(() => new Set(state.antiques), [state.antiques]);

  // Cancel any in-flight request only when modal closes or unmounts
  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      clearRecentMatchCache();
      setReadOrders(false);
      setProfile(null);
      setAccountInput('');
      setSyncResult(null);
      setProgress(null);
      setCommitReceipt(null);
      setCommitError(null);
      setInputError(null);
      setStep('input');
      setLookingUp(false);
      setCommitting(false);
      setRetryCountdown(0);
      return;
    }
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      clearRecentMatchCache();
    };
  }, [open]);

  // Focus account input when opening on the input step
  useEffect(() => {
    if (!open || step !== 'input') return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open, step]);

  // Esc key closes dialog
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        abortRef.current?.abort();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Countdown tick during 429 retry
  useEffect(() => {
    if (retryCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setRetryCountdown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCountdown]);

  // Antique -> latest match date lookup
  const antiqueDates = useMemo(() => {
    const map = new Map<string, number>();
    if (!syncResult) return map;
    for (const match of syncResult.recentMatches) {
      if (!match.startTime) continue;
      for (const antId of match.antiques) {
        const prev = map.get(antId) ?? 0;
        if (match.startTime > prev) map.set(antId, match.startTime);
      }
    }
    return map;
  }, [syncResult]);

  const netCleared = useMemo(
    () => (syncResult?.newClearedHeroes ?? []).filter(id => !clearedSet.has(id)),
    [syncResult, clearedSet],
  );
  const netAntiques = useMemo(
    () => (syncResult?.newAntiques ?? []).filter(id => !antiqueSet.has(id)),
    [syncResult, antiqueSet],
  );

  const selectedCount = selectedCleared.length + selectedAntiques.length;
  const topRecs = useMemo(() => recommendations.slice(0, 3), [recommendations]);

  if (!open) return null;

  const resetToInput = () => {setReadOrders(false);
    abortRef.current?.abort();
    abortRef.current = null;
    clearRecentMatchCache();
    setProfile(null);
    setAccountInput('');
    setLookingUp(false);
    setProgress(null);
    setRetryCountdown(0);
    setSyncResult(null);
    setCommitError(null);
    setCommitReceipt(null);
    setInputError(null);
    setStep('input');
  };

  const handleLookup = async (e: Event) => {
    e.preventDefault();
    const parsed = parseDotaAccountId(accountInput);
    if (!parsed.ok) {
      setInputError(parsed.reason);
      return;
    }
    setInputError(null);
    setLookingUp(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const summary = await fetchPlayerSummary(parsed.accountId32, controller.signal);
      if (controller.signal.aborted) return;
      setProfile(summary);
      setStep('confirm');
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('429')) {
        setSyncResult({
          profile: null,
          matchesScanned: 0,
          newClearedHeroes: [],
          inferredOwnedHeroes: [],
          newAntiques: [],
          recentMatches: [],
          lastSuccessAt: null,
          status: 'rate_limited',
        });
        setStep('error');
      } else if (msg.includes('401') || msg.includes('403') || msg.includes('404')) {
        setSyncResult({
          profile: null,
          matchesScanned: 0,
          newClearedHeroes: [],
          inferredOwnedHeroes: [],
          newAntiques: [],
          recentMatches: [],
          lastSuccessAt: null,
          status: 'private_profile',
        });
        setStep('error');
      } else {
        setSyncResult({
          profile: null,
          matchesScanned: 0,
          newClearedHeroes: [],
          inferredOwnedHeroes: [],
          newAntiques: [],
          recentMatches: [],
          lastSuccessAt: null,
          status: 'network_error',
        });
        setStep('error');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLookingUp(false);
      }
    }
  };

  const handleStartSync = async () => {
    if (!profile) return;
    if (!itemIdMap) {
      setInputError(isEn ? 'Item ID map is still loading, please retry shortly.' : '物品 ID 映射表尚未加载完成，请稍后重试。');
      return;
    }
    setCommitError(null);
    setProgress({ phase: 'profile', completed: 0, total: 0 });
    setRetryCountdown(0);
    setStep('syncing');

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await syncPlayerMidway(profile.accountId32, catalog, itemIdMap, {
        readOrders, profile,
        signal: controller.signal,
        onProgress: p => {
          setProgress(p);
          if (p.phase === 'retry' && p.retryAfterMs) {
            setRetryCountdown(Math.max(1, Math.ceil(p.retryAfterMs / 1000)));
          }
        },
      });
      if (controller.signal.aborted) return;
      if (result.profile) setProfile(result.profile);
      setSyncResult(result);

      if (result.status !== 'ok') {
        setStep('error');
        return;
      }

      setSelectedCleared([]);
      setSelectedAntiques([]);
      setStep('review');
    } catch {
      if (controller.signal.aborted) return;
      setSyncResult({
        profile,
        matchesScanned: 0,
        newClearedHeroes: [],
        inferredOwnedHeroes: [],
        newAntiques: [],
        recentMatches: [],
        lastSuccessAt: null,
        status: 'network_error',
      });
      setStep('error');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const toggleItem = (list: string[], setter: (next: string[]) => void, id: string) => {
    setter(list.includes(id) ? list.filter(item => item !== id) : [...list, id]);
  };

  const handleCommit = async () => {
    if (selectedCount === 0 || committing) return;
    setCommitting(true);
    setCommitError(null);
    const patch: BatchSavePatch = {};
    if (selectedCleared.length) patch.clearedHeroes = selectedCleared;
    if (selectedAntiques.length) patch.antiques = selectedAntiques;
    const label = isEn ? 'OpenDota Sync' : 'OpenDota 同步';

    try {
      const receipt = await onCommitSync(patch, label);
      setCommitReceipt(receipt);
      setStep('done');
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : (isEn ? 'Failed to save locally, please retry.' : '写入本地存档失败，请重试。'));
    } finally {
      setCommitting(false);
    }
  };

  const progressPercent = (() => {
    if (!progress) return 10;
    if (progress.phase === 'profile') return 18;
    if (progress.phase === 'list') return 35;
    if (progress.total > 0) {
      return Math.min(98, Math.round(35 + (progress.completed / progress.total) * 63));
    }
    return 45;
  })();

  const progressLabel = (() => {
    if (isEn) {
      if (!progress) return 'Preparing...';
      if (progress.phase === 'profile') return 'Verifying public player profile...';
      if (progress.phase === 'list') return 'Checking up to 10 event candidates...';
      if (progress.phase === 'retry') {
        return retryCountdown > 0
          ? `Rate limited, retrying in ${retryCountdown}s...`
          : 'Rate limited, retrying automatically...';
      }
      return progress.total > 0
        ? `Scanning endgame 6-slot antiques (${progress.completed} / ${progress.total})...`
        : 'Fetching match details...';
    }
    if (!progress) return '正在准备…';
    if (progress.phase === 'profile') return '正在核对公开玩家资料…';
    if (progress.phase === 'list') return '正在从近期记录筛选最多 10 局活动候选…';
    if (progress.phase === 'retry') {
      return retryCountdown > 0
        ? `触发接口限流，${retryCountdown} 秒后自动重试…`
        : '触发接口限流，正在自动重试…';
    }
    return progress.total > 0
      ? `正在扫描对局终局 6 格古董（${progress.completed} / ${progress.total}）…`
      : '正在拉取对局详情…';
  })();

  const errorCopy = syncResult ? getSyncErrorCopy(syncResult.status, lang) : getSyncErrorCopy('network_error', lang);

  return (
    <div
      class="mv-modal-backdrop mv-opendota-backdrop"
      role="presentation"
      onClick={e => {
        if (e.target === e.currentTarget) {
          abortRef.current?.abort();
          onClose();
        }
      }}
    >
      <div
        class="mv-modal mv-opendota-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mv-opendota-title"
      >
        <header class="mv-modal-header mv-opendota-header">
          <div>
            <h2 id="mv-opendota-title" class="mv-modal-title">
              {isEn ? 'OpenDota Match Sync' : 'OpenDota 战绩同步'}
            </h2>
            <p class="mv-modal-subtitle">
              {isEn
                ? 'Direct browser call to public API (no login) · Additive only for clears & endgame antiques'
                : '纯浏览器直连公开 API（零登录、零密码）· 仅增补本人已通关凭证与终局古董'}
            </p>
          </div>
          <button
            type="button"
            class="mv-modal-close"
            aria-label={isEn ? 'Close OpenDota sync' : '关闭 OpenDota 同步'}
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
          >
            ×
          </button>
        </header>

        <div class="mv-modal-body mv-opendota-body">
          {step === 'input' && (
            <form class="mv-opendota-form" onSubmit={handleLookup}>
              <p id="mv-query-notice" class="mv-query-notice">
                {isEn
                  ? 'Find Player sends your account ID to OpenDota. It can see your IP address. We only request public matches after you confirm. You can always record progress by hand.'
                  : '点「查询玩家」会把好友 ID 发给 OpenDota，对方也能看到你的 IP。确认后才查公开对局。你也可以跳过，手动记录。'}
              </p>
              <label class="mv-opendota-label" for="mv-opendota-id-input">
                {isEn ? 'Dota 2 Friend ID or SteamID64' : 'Dota 2 好友 ID 或 SteamID64'}
              </label>
              <div class="mv-opendota-input-row">
                <input
                  ref={inputRef}
                  id="mv-opendota-id-input"
                  aria-describedby="mv-query-notice"
                  autoComplete="off"
                  spellcheck={false}
                  class="mv-opendota-input"
                  type="text"
                  inputMode="numeric"
                  placeholder={isEn ? 'Numeric Friend ID or SteamID64' : '输入好友 ID 或 SteamID64'}
                  value={accountInput}
                  onInput={e => {
                    setAccountInput((e.currentTarget as HTMLInputElement).value);
                    if (inputError) setInputError(null);
                  }}
                />
                <button type="submit" class="mv-btn mv-btn-primary" disabled={lookingUp || !accountInput.trim()}>
                  {lookingUp ? (isEn ? 'Searching...' : '查询中…') : (isEn ? 'Find Player' : '查询玩家')}
                </button>
              </div>
              {inputError && <p class="mv-opendota-inline-error" role="alert">{inputError}</p>}

              <div class="mv-opendota-boundary-note">
                <strong>{isEn ? 'What we check' : '查询范围'}</strong>
                <ul>
                  <li>
                    {isEn
                      ? 'Checks up to 10 recent public event candidates (requires "Expose Public Match Data").'
                      : '从近期公开记录里最多复核 10 局活动候选（需在游戏内开启「公开比赛数据」）。'}
                  </li>
                  <li>
                    {isEn
                      ? <><strong>Confirm each clear yourself.</strong> The Radiant flag cannot verify a clear or event tier. No N5 mark is added.</>
                      : <><strong>请逐项确认通关。</strong> 天辉判胜无法核实整局通关或难度，也不会写入 N5。</>}
                  </li>
                  <li>
                    {isEn
                      ? <>Public responses may include all players. <strong>Only your own final six slots</strong> are used to identify antiques.</>
                      : <>公开对局可能包含全队数据。<strong>只用所选账号的终局 6 格识别古董</strong>，队友装备不会写入。</>}
                  </li>
                </ul>
              </div>
            </form>
          )}

          {step === 'confirm' && profile && (
            <div class="mv-opendota-confirm">
              <p class="mv-opendota-step-tip">
                {isEn ? 'Confirm this is your account before importing:' : '请确认这是你的账号，避免误合入他人战绩。'}
              </p>
              <div class="mv-opendota-profile-card">
                <div class="mv-opendota-avatar mv-opendota-avatar--fallback" aria-hidden="true">
                  {profile.nickname.slice(0, 1).toUpperCase()}
                </div>
                <div class="mv-opendota-profile-meta">
                  <div class="mv-opendota-nickname">{profile.nickname}</div>
                  <div class="mv-opendota-account-id">{isEn ? `Friend ID: ${profile.accountId32}` : `好友 ID：${profile.accountId32}`}</div>
                  {profile.profileUrl && /^https:\/\/steamcommunity\.com\/(?:profiles|id)\//i.test(profile.profileUrl) && (
                    <a
                      class="mv-opendota-profile-link"
                      href={profile.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {isEn ? 'Open Steam Profile ↗' : '打开 Steam 主页核对 ↗'}
                    </a>
                  )}
                </div>
              </div>
              <label class="tv-check"><input type="checkbox" checked={readOrders} onChange={e=>setReadOrders(e.currentTarget.checked)} />
                <span>{isEn?'This is my account. Show its recorded purchases. Sync requests the full public response either way. Closing discards the preview.':'我确认这是自己的账号，同时查看已记录的购买顺序。同步会读取整场公开响应，只展示所选账号的记录。关闭后清除预览。'}</span>
              </label>
              {inputError && <p class="mv-opendota-inline-error" role="alert">{inputError}</p>}
              <div class="mv-opendota-actions">
                <button type="button" class="mv-btn mv-btn-ghost" onClick={resetToInput}>
                  {isEn ? 'Switch Account' : '换个账号'}
                </button>
                <button
                  type="button"
                  class="mv-btn mv-btn-primary"
                  disabled={!itemIdMap}
                  onClick={handleStartSync}
                >
                  {itemIdMap
                    ? (isEn ? 'Confirm & Sync' : '确认并拉取同步')
                    : (isEn ? 'Loading item map...' : '等待物品映射加载…')}
                </button>
              </div>
            </div>
          )}

          {step === 'syncing' && (
            <div class="mv-opendota-syncing" aria-live="polite">
              <div class="mv-opendota-progress-head">
                <span>{progressLabel}</span>
                <span class="mv-opendota-progress-pct">{progressPercent}%</span>
              </div>
              <div class="mv-opendota-progress-track" role="progressbar" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}>
                <div class="mv-opendota-progress-bar" style={{ width: `${progressPercent}%` }} />
              </div>
              <p class="mv-opendota-sync-hint">
                {isEn
                  ? 'Rate limit protection active (max 10 matches, concurrency 2, 6s timeout). Safe to cancel anytime.'
                  : '已启用限流保护（最多扫描 10 局，并发 2，单请求 6 秒超时）。可随时取消，不会修改旧进度。'}
              </p>
              <div class="mv-opendota-actions">
                <button type="button" class="mv-btn mv-btn-ghost" onClick={resetToInput}>
                  {isEn ? 'Cancel' : '取消同步'}
                </button>
              </div>
            </div>
          )}

          {step === 'error' && (
            <div class={`mv-opendota-error mv-opendota-error--${syncResult?.status ?? 'network_error'}`} role="alert">
              <div class="mv-opendota-error-title">{errorCopy.title}</div>
              <p class="mv-opendota-error-detail">{errorCopy.detail}</p>
              <p class="mv-opendota-error-tip">{errorCopy.tip}</p>
              <div class="mv-opendota-actions">
                <button type="button" class="mv-btn mv-btn-ghost" onClick={resetToInput}>
                  {isEn ? 'Re-enter ID' : '重新输入 ID'}
                </button>
                {profile && syncResult?.status !== 'private_profile' && (
                  <button type="button" class="mv-btn mv-btn-primary" onClick={handleStartSync}>
                    {isEn ? 'Retry' : '再试一次'}
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 'review' && syncResult && (
            <div class="mv-opendota-review">
              <div class="mv-opendota-summary-bar">
                <span>
                  {isEn
                    ? <>Scanned <strong>{syncResult.matchesScanned}</strong> matches ({syncResult.recentMatches.length} event candidates)</>
                    : <>已扫描 <strong>{syncResult.matchesScanned}</strong> 局对局（匹配 {syncResult.recentMatches.length} 局活动候选）</>}
                </span>
                <button type="button" class="mv-link-btn" onClick={resetToInput}>
                  {isEn ? 'Switch Account' : '更换账号'}
                </button>
              </div>

              {!!syncResult.unavailableDetails && <p role="status">{isEn
                ? syncResult.unavailableDetails + ' details were missing or could not be verified.'
                : syncResult.unavailableDetails + ' 局详情缺失或未通过核对，已跳过。'}</p>}
              {syncResult.unverifiedItems && <p role="status">{isEn
                ? 'Item mapping not fully verified. Some items cannot be identified.'
                : '物品编号表未完全匹配，部分装备无法识别。'}</p>}
              <Personal cat={catalog} full={fullCatalog} focus={focusHero} rows={personalRows(syncResult.recentMatches)} en={isEn} />
              <p class="mv-opendota-section-note">{isEn?'Review the event and each antique before saving. Unknown or invalid start dates are excluded. The local ID dictionary covers 31 antiques. Actual coverage depends on OpenDota.':'请核对玩法与古董，再选择入藏。缺日期或日期越界的详情已排除。编号表覆盖 31 件古董，实际返回范围取决于 OpenDota。'}</p>
              {/* 1. Cleared heroes (verdigris badge, NEVER N5) */}
              <section class="mv-opendota-section mv-opendota-section--cleared">
                <header class="mv-opendota-section-head">
                  <h3>
                    {isEn ? 'Review potential clears' : '待核对的通关候选'}
                    <span class="mv-badge mv-badge-verdigris">
                      {isEn ? 'Verdigris · Never N5' : '绿色铜绿 · 绝不标 N5'}
                    </span>
                  </h3>
                  <span class="mv-opendota-section-count">
                    {isEn ? `+${netCleared.length}` : `新增 ${netCleared.length} 位`}
                  </span>
                </header>
                <p class="mv-opendota-section-note">
                  {isEn
                    ? 'Only event filters, dates and Radiant flags are checked. Select only personally confirmed Midway clears. Never adds N5.'
                    : '这里只核到活动房型、日期和天辉判胜。请确认自己确实通关迷乱奇境，再手动勾选。不会写入 N5。'}
                </p>
                {syncResult.newClearedHeroes.length === 0 ? (
                  <div class="mv-opendota-empty">{isEn ? 'No new winning heroes detected.' : '未检测到新的胜局英雄。'}</div>
                ) : (
                  <div class="mv-opendota-chip-grid">
                    {syncResult.newClearedHeroes.map(heroId => {
                      const hero = heroById.get(heroId);
                      const already = clearedSet.has(heroId);
                      const checked = !already && selectedCleared.includes(heroId);
                      return (
                        <label
                          key={heroId}
                          class={`mv-opendota-item ${already ? 'is-owned' : ''} ${checked ? 'is-checked' : ''}`}
                        >
                          <input
                            type="checkbox"
                            disabled={already}
                            checked={already || checked}
                            onChange={() => toggleItem(selectedCleared, setSelectedCleared, heroId)}
                          />
                          {hero && (
                            <span class="mv-sprite" style={getSpriteStyle(hero.sprite, catalog.sheets, 32)} />
                          )}
                          <span class="mv-opendota-item-text">
                            <strong>{hero ? pickName(lang, hero) : heroId}</strong>
                            <small>{isEn ? (already ? 'Already cleared' : 'I confirm this clear') : (already ? '已有通关凭证' : '我确认已通关（非 N5）')}</small>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </section>

              <p class="mv-opendota-section-note">
                {isEn ? 'Heroes played do not prove ownership or N5. Mark both manually.' : '使用过英雄不能证明拥有或 N5 通关，这两项请手动记录。'}
              </p>

              <section class="mv-opendota-section mv-opendota-section--antiques">
                <header class="mv-opendota-section-head">
                  <h3>{isEn ? 'Endgame 6-Slot Antiques' : '终局 6 格合成古董'}</h3>
                  <span class="mv-opendota-section-count">
                    {isEn ? `+${netAntiques.length}` : `新增 ${netAntiques.length} 件`}
                  </span>
                </header>
                <p class="mv-opendota-section-note">
                  {isEn
                    ? 'Only antiques found in your own final 6 inventory slots (teammate items ignored):'
                    : '仅统计你本人终局栏位出现过的古董（含最近对局日期，不计队友装备）：'}
                </p>
                {syncResult.newAntiques.length === 0 ? (
                  <div class="mv-opendota-empty">{isEn ? 'No antiques found in recent final slots.' : '近期终局栏位未检测到古董。'}</div>
                ) : (
                  <div class="mv-opendota-chip-grid">
                    {syncResult.newAntiques.map(antId => {
                      const antique = antiqueById.get(antId);
                      const already = antiqueSet.has(antId);
                      const checked = !already && selectedAntiques.includes(antId);
                      const dateStr = formatMatchDate(antiqueDates.get(antId), lang);
                      return (
                        <label
                          key={antId}
                          class={`mv-opendota-item ${already ? 'is-owned' : ''} ${checked ? 'is-checked' : ''}`}
                        >
                          <input
                            type="checkbox"
                            disabled={already}
                            checked={already || checked}
                            onChange={() => toggleItem(selectedAntiques, setSelectedAntiques, antId)}
                          />
                          {antique && (
                            <span class="mv-sprite" style={getSpriteStyle(antique.sprite, catalog.sheets, 32)} />
                          )}
                          <span class="mv-opendota-item-text">
                            <strong>{antique ? pickName(lang, antique) : antId}</strong>
                            <small>
                              {already
                                ? (isEn ? 'Already collected' : '已在藏馆')
                                : (isEn ? `Match date: ${dateStr}` : `对局日期：${dateStr}`)}
                              {antique?.countsForAchievement ? (isEn ? ' · Counts for ach' : ' · 计入成就') : ''}
                            </small>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </section>

              {commitError && <p class="mv-opendota-inline-error" role="alert">{commitError}</p>}

              <div class="mv-opendota-ceremony-bar">
                <button type="button" class="mv-btn mv-btn-ghost" onClick={onClose}>
                  {isEn ? 'Skip for now' : '暂不入藏'}
                </button>
                <button
                  type="button"
                  class="mv-btn mv-btn-wax mv-opendota-stamp-btn"
                  disabled={selectedCount === 0 || committing}
                  onClick={handleCommit}
                >
                  {committing
                    ? (isEn ? 'Stamping...' : '正在盖章入藏…')
                    : selectedCount > 0
                      ? (isEn ? `Stamp & Save (+${selectedCount})` : `盖章入藏 (+${selectedCount})`)
                      : (isEn ? 'Nothing new' : '暂无可新增项')}
                </button>
              </div>
            </div>
          )}

          {step === 'done' && commitReceipt && (
            <div class="mv-opendota-done">
              <div class="mv-opendota-seal-banner">
                <span class="mv-opendota-wax-seal" aria-hidden="true">{isEn ? '✓' : '印'}</span>
                <div>
                  <h3>
                    {isEn
                      ? `Added to vault (+${commitReceipt.addedCount})`
                      : `本次入藏 (+${commitReceipt.addedCount})`}
                  </h3>
                  <p>
                    {isEn
                      ? 'Merged additively into your local vault without overwriting existing records.'
                      : '已以「只增不减」方式合并进本地藏馆，未覆盖或删除你原有的任何记录。'}
                  </p>
                </div>
              </div>

              {props.temporary && <p role="alert" class="mv-save-inline">{isEn ? 'Temporary session. Back up before leaving.' : '仅本页有效，请立即备份。'}</p>}
              <section class="mv-opendota-next-heroes">
                <h4>{isEn ? 'Top 3 Heroes Next' : '下局最赚 3 位英雄'}</h4>
                <div class="mv-opendota-rec-list">
                  {topRecs.map((rec, idx) => (
                    <button
                      key={rec.heroId}
                      type="button"
                      class="mv-opendota-rec-card"
                      onClick={() => {
                        onSelectHero(rec.heroId);
                        onClose();
                      }}
                    >
                      <span class="mv-opendota-rec-rank">#{idx + 1}</span>
                      <span class="mv-sprite" style={getSpriteStyle(rec.hero.sprite, catalog.sheets, 40)} />
                      <div class="mv-opendota-rec-body">
                        <div class="mv-opendota-rec-name">
                          <strong>{pickName(lang, rec.hero)}</strong>
                          <span class="mv-opendota-rec-score">
                            {isEn ? `Score ${rec.score.toFixed(1)}` : `推荐分 ${rec.score.toFixed(1)}`}
                          </span>
                        </div>
                        <p class="mv-opendota-rec-reason">
                          {isEn
                            ? [
                              rec.needsN5 ? 'Needs N5 (+2)' : '',
                              rec.missingSouvenirs.length ? `${rec.missingSouvenirs.length} missing souv` : '',
                              rec.uncraftedAntiques.length ? `${rec.uncraftedAntiques.length} uncrafted ant` : '',
                            ].filter(Boolean).join('; ') || 'All goals covered'
                            : rec.reason}
                        </p>
                      </div>
                      <span class="mv-opendota-rec-go" aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
              </section>

              <div class="mv-opendota-actions">
                <button type="button" class="mv-btn mv-btn-primary" onClick={onClose}>
                  {isEn ? 'Back to Vault' : '返回奇珍藏馆'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
