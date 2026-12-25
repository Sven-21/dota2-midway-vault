import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getSpriteStyle } from '../core/catalog';
import { pickName } from '../core/i18n';
import { recognizeSouvenirFiles } from '../core/recognizer/index';
import type {
  BatchRecognizeResult,
  CatalogLite,
  Lang,
  RecognizedHit,
  RecognizeProgress,
  RecognizerTemplatePack,
  SaveState,
} from '../types/schema';

export interface ScreenshotModalProps {
  open: boolean;
  lang?: Lang;
  onClose: () => void;
  catalog: CatalogLite;
  templates: RecognizerTemplatePack | null;
  state: SaveState;
  temporary?: boolean;
  onCommitBatch: (souvenirIds: string[], label: string) => Promise<{ batchId: string; addedCount: number }>;
  onUndoBatch: (batchId: string) => Promise<void>;
}

interface MergedBatch {
  added: RecognizedHit[];
  conflicts: RecognizedHit[];
  needsReview: RecognizedHit[];
  failedFiles: Array<{ name: string; reason: string }>;
  suspectedCameraCapture: boolean;
  fileCount: number;
}

const EMPTY_BATCH: MergedBatch = {
  added: [],
  conflicts: [],
  needsReview: [],
  failedFiles: [],
  suspectedCameraCapture: false,
  fileCount: 0,
};

function mergeResults(prev: MergedBatch, next: BatchRecognizeResult, addedFileCount: number): MergedBatch {
  const dedupeHits = (existing: RecognizedHit[], incoming: RecognizedHit[], blockIds: Set<string>) => {
    const out = [...existing];
    const seen = new Set(existing.map(h => h.id));
    for (const hit of incoming) {
      if (blockIds.has(hit.id) || seen.has(hit.id)) continue;
      seen.add(hit.id);
      out.push(hit);
    }
    return out;
  };

  const added = dedupeHits(prev.added, next.added, new Set());
  const addedIds = new Set(added.map(h => h.id));
  const conflicts = dedupeHits(prev.conflicts, next.conflicts, addedIds);
  const usedIds = new Set([...addedIds, ...conflicts.map(h => h.id)]);
  const needsReview = dedupeHits(prev.needsReview, next.needsReview, usedIds);

  return {
    added,
    conflicts,
    needsReview,
    failedFiles: [...prev.failedFiles, ...next.failedFiles],
    suspectedCameraCapture: prev.suspectedCameraCapture || next.suspectedCameraCapture,
    fileCount: prev.fileCount + addedFileCount,
  };
}

function formatConfidence(value: number): string {
  const pct = value <= 1 ? value * 100 : value;
  return `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
}

const UNDO_WINDOW_MS = 5000;

interface CommitReceipt {
  batchId: string;
  addedCount: number;
  expiresAt: number;
}

export function ScreenshotModal(props: ScreenshotModalProps): JSX.Element | null {
  const { open, lang = 'zh', onClose, catalog, templates, state, onCommitBatch, onUndoBatch } = props;
  const isEn = lang === 'en';

  const [batch, setBatch] = useState<MergedBatch>(EMPTY_BATCH);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [hasRun, setHasRun] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<RecognizeProgress | null>(null);
  const [committing, setCommitting] = useState(false);
  const [commitReceipt, setCommitReceipt] = useState<CommitReceipt | null>(null);
  const [undoRemainingMs, setUndoRemainingMs] = useState(0);
  const [undoing, setUndoing] = useState(false);
  const [undone, setUndone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const souvenirById = useMemo(() => new Map(catalog.souvenirs.map(s => [s.id, s])), [catalog.souvenirs]);
  const collectedSet = useMemo(() => new Set(state.souvenirs), [state.souvenirs]);

  // Abort active recognition only on close or unmount (not on parent re-renders with new onClose)
  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setProcessing(false);
      return;
    }
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [open]);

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

  // Countdown matching saveStore's 5000ms undo window
  useEffect(() => {
    if (!commitReceipt || undone) {
      setUndoRemainingMs(0);
      return;
    }
    const update = () => {
      const remaining = Math.max(0, commitReceipt.expiresAt - Date.now());
      setUndoRemainingMs(remaining);
      return remaining;
    };
    if (update() === 0) return;
    const timer = window.setInterval(() => {
      if (update() === 0) window.clearInterval(timer);
    }, 200);
    return () => window.clearInterval(timer);
  }, [commitReceipt, undone]);

  const netSelectedIds = useMemo(
    () => [...selectedIds].filter(id => !collectedSet.has(id)),
    [selectedIds, collectedSet],
  );

  if (!open) return null;

  const handleFilesSelected = async (event: Event, append: boolean) => {
    const input = event.currentTarget as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    // Reset input immediately so picking the exact same file again triggers onChange in X5/WKWebView
    input.value = '';
    if (!files.length) return;
    if (!templates) {
      setErrorMsg(isEn ? 'Recognition templates are still loading, please retry shortly.' : '识别模板尚未加载完成，请稍后重试。');
      return;
    }

    setErrorMsg(null);
    setCommitReceipt(null);
    setUndoRemainingMs(0);
    setUndone(false);
    setProcessing(true);
    setProgress({ phase: 'decode', completed: 0, total: files.length, fileName: files[0].name });

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await recognizeSouvenirFiles(files, templates, collectedSet, {
        signal: controller.signal,
        onProgress: p => setProgress(p),
      });
      if (controller.signal.aborted) return;

      setBatch(prev => (append ? mergeResults(prev, result, files.length) : mergeResults(EMPTY_BATCH, result, files.length)));
      setSelectedIds(prev => {
        const next = append ? new Set(prev) : new Set<string>();
        // Default: ONLY `added` uncollected hits are checked; conflicts & needsReview stay unchecked!
        for (const hit of result.added) {
          if (!collectedSet.has(hit.id)) next.add(hit.id);
        }
        return next;
      });
      setHasRun(true);
    } catch (err) {
      if (controller.signal.aborted) return;
      setErrorMsg(err instanceof Error ? err.message : (isEn ? 'Recognition failed. Please use PNG/JPG/WebP screenshots.' : '截图识别失败，请确认图片格式为 PNG/JPG/WebP。'));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setProcessing(false);
      }
    }
  };

  const toggleId = (id: string) => {
    if (collectedSet.has(id)) return;
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleResetBatch = () => {
    abortRef.current?.abort();
    setBatch(EMPTY_BATCH);
    setSelectedIds(new Set());
    setHasRun(false);
    setCommitReceipt(null);
    setUndoRemainingMs(0);
    setUndone(false);
    setErrorMsg(null);
  };

  const handleCommit = async () => {
    if (!netSelectedIds.length || committing) return;
    setCommitting(true);
    setErrorMsg(null);
    try {
      const receipt = await onCommitBatch(
        netSelectedIds,
        isEn ? `Screenshot Scan (${batch.fileCount} img)` : `截图识图入藏（${batch.fileCount} 张）`,
      );
      setCommitReceipt({ ...receipt, expiresAt: Date.now() + UNDO_WINDOW_MS });
      setUndoRemainingMs(UNDO_WINDOW_MS);
      setUndone(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : (isEn ? 'Batch import failed, please retry.' : '批量入藏写入失败，请重试。'));
    } finally {
      setCommitting(false);
    }
  };

  const handleUndo = async () => {
    if (!commitReceipt || undoing || undone) return;
    if (Date.now() >= commitReceipt.expiresAt) {
      setUndoRemainingMs(0);
      setErrorMsg(isEn ? '5-second undo window expired.' : '已超过 5 秒撤销窗口，无法整批撤销。');
      return;
    }
    setUndoing(true);
    setErrorMsg(null);
    try {
      await onUndoBatch(commitReceipt.batchId);
      setUndone(true);
      setUndoRemainingMs(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : (isEn ? 'Undo failed, retry later.' : '撤销失败，可稍后在藏馆重试。'));
    } finally {
      setUndoing(false);
    }
  };

  const renderHitRow = (hit: RecognizedHit, columnKind: 'added' | 'conflict' | 'review') => {
    const souvenir = souvenirById.get(hit.id);
    const already = collectedSet.has(hit.id);
    const checked = !already && selectedIds.has(hit.id);

    return (
      <div
        key={`${columnKind}-${hit.id}-${hit.fileName}-${hit.row}-${hit.column}`}
        class={`mv-screenshot-hit ${already ? 'is-owned' : ''} ${checked ? 'is-checked' : ''}`}
      >
        <label class="mv-screenshot-hit-label">
          <input
            type="checkbox"
            disabled={already}
            checked={already || checked}
            onChange={() => toggleId(hit.id)}
          />
          {souvenir && (
            <span class="mv-sprite" style={getSpriteStyle(souvenir.sprite, catalog.sheets, 36)} />
          )}
          <div class="mv-screenshot-hit-body">
            <div class="mv-screenshot-hit-title">
              <strong>{souvenir ? pickName(lang, souvenir) : hit.id}</strong>
              <span class="mv-screenshot-conf">{formatConfidence(hit.confidence)}</span>
            </div>
            <div class="mv-screenshot-hit-meta">
              {already
                ? (isEn ? 'Already collected (skipped)' : '藏馆已收录（自动跳过）')
                : (isEn ? `${hit.fileName} · R${hit.row + 1} C${hit.column + 1}` : `${hit.fileName} · 第 ${hit.row + 1} 行第 ${hit.column + 1} 列`)}
            </div>
            {hit.reason && <div class="mv-screenshot-hit-reason">{hit.reason}</div>}
          </div>
        </label>
        {columnKind !== 'added' && hit.alternatives && hit.alternatives.length > 0 && (
          <div class="mv-screenshot-alts">
            <span>{isEn ? 'Alts: ' : '候选：'}</span>
            {hit.alternatives.slice(0, 3).map(altId => {
              const alt = souvenirById.get(altId);
              const altAlready = collectedSet.has(altId);
              const altSelected = selectedIds.has(altId);
              return (
                <button
                  key={altId}
                  type="button"
                  disabled={altAlready}
                  class={`mv-screenshot-alt-chip ${altSelected ? 'is-checked' : ''}`}
                  onClick={() => toggleId(altId)}
                >
                  {alt ? pickName(lang, alt) : altId}{altAlready ? (isEn ? ' (owned)' : '（已有）') : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const progressPct = progress && progress.total > 0
    ? Math.round((progress.completed / progress.total) * 100)
    : 0;

  return (
    <div
      class="mv-modal-backdrop mv-screenshot-backdrop"
      role="presentation"
      onClick={e => {
        if (e.target === e.currentTarget) {
          abortRef.current?.abort();
          onClose();
        }
      }}
    >
      <div
        class="mv-modal mv-modal--wide mv-screenshot-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mv-screenshot-title"
      >
        <header class="mv-modal-header mv-screenshot-header">
          <div>
            <h2 id="mv-screenshot-title" class="mv-modal-title">
              {isEn ? 'Screenshot Batch Scan' : '截图批量识图'}
            </h2>
            <p class="mv-modal-subtitle">
              <span class="mv-badge mv-badge-verdigris">
                {isEn ? '100% Local · Zero Upload' : '纯本地计算，零上传'}
              </span>
              {' '}
              {isEn
                ? 'Additive safe merge · Multi-screenshot scrolling supported'
                : '只增不减安全合并 · 支持多屏滚屏截图一次性批量识别'}
            </p>
          </div>
          <button
            type="button"
            class="mv-modal-close"
            aria-label={isEn ? 'Close screenshot scan' : '关闭截图识图'}
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
          >
            ×
          </button>
        </header>

        <div class="mv-modal-body mv-screenshot-body">
          {/* Top instructions + original screenshot warning */}
          <div class="mv-screenshot-guide">
            <ol class="mv-screenshot-steps">
              {isEn ? (
                <>
                  <li>Open Dota 2 Midway souvenir collection screen</li>
                  <li>Take original screenshots (scroll &amp; capture multiple if needed)</li>
                  <li>Review Added / Conflicts / Needs Review, then stamp</li>
                </>
              ) : (
                <>
                  <li>打开 Dota 2 迷乱奇境纪念品收集页</li>
                  <li>截取原图（长列表可滚屏多截几张）</li>
                  <li>核对「新增 / 冲突 / 待确认」后盖章入藏</li>
                </>
              )}
            </ol>
            <div class="mv-screenshot-warning" role="note">
              <strong>
                {isEn
                  ? 'Tip: Use original uncompressed screenshots!'
                  : '重要提醒：请选游戏原截图或微信勾选原图，勿传压缩图！'}
              </strong>
              <span>
                {isEn
                  ? 'Compressed thumbnails blur circular icon edges and increase mismatches.'
                  : '压缩缩略图会导致圆形图标边缘模糊，增加误识别或落入「待确认」。'}
              </span>
            </div>
          </div>

          {/* WeChat X5 / iOS WKWebView safe file triggers: NEVER hidden + JS .click() */}
          <div class="mv-screenshot-picker-row">
            <label
              class={`mv-file-trigger mv-btn mv-btn-primary ${processing || !templates ? 'is-disabled' : ''}`}
              style={{ position: 'relative', overflow: 'hidden', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <span>
                {hasRun
                  ? (isEn ? 'Re-scan Images' : '重新选图识别')
                  : (isEn ? 'Choose Screenshots (Multi)' : '选择截图（支持多选）')}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                disabled={processing || !templates}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  opacity: 0.01,
                  cursor: processing || !templates ? 'not-allowed' : 'pointer',
                  fontSize: '0px',
                }}
                onChange={e => handleFilesSelected(e, false)}
              />
            </label>

            <label
              class={`mv-file-trigger mv-file-trigger--append mv-btn mv-btn-ghost ${processing || !templates ? 'is-disabled' : ''}`}
              style={{ position: 'relative', overflow: 'hidden', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <span>{isEn ? '+ Add More' : '+ 追加一张'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                disabled={processing || !templates}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  opacity: 0.01,
                  cursor: processing || !templates ? 'not-allowed' : 'pointer',
                  fontSize: '0px',
                }}
                onChange={e => handleFilesSelected(e, true)}
              />
            </label>

            {hasRun && !processing && (
              <button type="button" class="mv-link-btn" onClick={handleResetBatch}>
                {isEn ? 'Clear results' : '清空当前结果'}
              </button>
            )}
          </div>

          {!templates && (
            <div class="mv-screenshot-notice">
              {isEn ? 'Loading local 16×16 icon templates...' : '正在加载本地 16×16 图标特征模板，请稍候…'}
            </div>
          )}

          {processing && progress && (
            <div class="mv-screenshot-progress" aria-live="polite">
              <div class="mv-screenshot-progress-head">
                <span>
                  {progress.phase === 'decode'
                    ? (isEn ? 'Decoding: ' : '正在解码图片：')
                    : (isEn ? 'Matching icons: ' : '正在本地匹配图标：')}
                  {progress.fileName}
                </span>
                <span>{progress.completed} / {progress.total}</span>
              </div>
              <div class="mv-opendota-progress-track">
                <div class="mv-opendota-progress-bar" style={{ width: `${Math.max(10, progressPct)}%` }} />
              </div>
              <button type="button" class="mv-link-btn" onClick={() => abortRef.current?.abort()}>
                {isEn ? 'Cancel scan' : '取消本次识别'}
              </button>
            </div>
          )}

          {errorMsg && <div class="mv-opendota-inline-error" role="alert">{errorMsg}</div>}

          {props.temporary && <p class="mv-save-inline" role="alert">{isEn ? 'Temporary session. Back up before leaving.' : '仅本页有效，离开前请备份。'}</p>}
          {commitReceipt && (
            <div class={`mv-screenshot-receipt ${undone ? 'is-undone' : ''}`} role="status">
              <div>
                {undone ? (
                  <strong>{isEn ? 'Batch undone (restored previous state)' : '已整批撤销入藏（恢复至合并前状态）'}</strong>
                ) : (
                  <>
                    <strong>
                      {isEn
                        ? `Stamped +${commitReceipt.addedCount} souvenirs!`
                        : `已盖章入藏 +${commitReceipt.addedCount} 件纪念品！`}
                    </strong>
                    <span>
                      {isEn ? ' (Additive only, existing items untouched)' : '（严格只增不减，原有收集项未受影响）'}
                    </span>
                  </>
                )}
              </div>
              {!undone && (
                undoRemainingMs > 0 ? (
                  <button type="button" class="mv-btn mv-btn-ghost" disabled={undoing} onClick={handleUndo}>
                    {undoing
                      ? (isEn ? 'Undoing...' : '正在撤销…')
                      : (isEn ? `Undo batch (${Math.ceil(undoRemainingMs / 1000)}s)` : `撤销本次整批（${Math.ceil(undoRemainingMs / 1000)}s）`)}
                  </button>
                ) : (
                  <button type="button" class="mv-btn mv-btn-ghost" disabled>
                    {isEn ? '5s undo window expired' : '已超过 5 秒撤销窗口'}
                  </button>
                )
              )}
            </div>
          )}

          {hasRun && batch.suspectedCameraCapture && (
            <div class="mv-screenshot-camera-warn" role="alert">
              <strong>{isEn ? 'Possible camera photo warning: ' : '疑似手机拍屏警示：'}</strong>
              {isEn
                ? 'Glare, color cast or perspective distortion detected. Review "Needs Review" carefully or upload direct screenshots.'
                : '检测到反光、偏色或透视畸变特征，识别可信度已下降。建议核对「待确认」栏，或改传电脑原截图 / 微信原图。'}
            </div>
          )}

          {hasRun && batch.failedFiles.length > 0 && (
            <div class="mv-screenshot-failed" role="alert">
              <strong>{isEn ? 'Failed to parse (other files unaffected):' : '以下文件未能解析（不影响其他图片）：'}</strong>
              <ul>
                {batch.failedFiles.map((f, i) => (
                  <li key={`${f.name}-${i}`}><code>{f.name}</code>{isEn ? ': ' : '：'}{f.reason}</li>
                ))}
              </ul>
            </div>
          )}

          {hasRun && (
            <div class="mv-screenshot-columns">
              {/* Column 1: Added (default checked) */}
              <section class="mv-screenshot-col mv-screenshot-col--added">
                <header class="mv-screenshot-col-head">
                  <h3>{isEn ? 'Added (checked)' : '新增（默认勾选）'}</h3>
                  <span class="mv-badge mv-badge-brass">{batch.added.length}</span>
                </header>
                <div class="mv-screenshot-col-list">
                  {batch.added.length === 0 ? (
                    <p class="mv-screenshot-col-empty">{isEn ? 'No high-confidence additions.' : '暂无高置信度新增项。'}</p>
                  ) : (
                    batch.added.map(hit => renderHitRow(hit, 'added'))
                  )}
                </div>
              </section>

              {/* Column 2: Conflicts (default unchecked) */}
              <section class="mv-screenshot-col mv-screenshot-col--conflict">
                <header class="mv-screenshot-col-head">
                  <h3>{isEn ? 'Conflicts (unchecked)' : '冲突（默认不勾选）'}</h3>
                  <span class="mv-badge mv-badge-wax">{batch.conflicts.length}</span>
                </header>
                <div class="mv-screenshot-col-list">
                  {batch.conflicts.length === 0 ? (
                    <p class="mv-screenshot-col-empty">{isEn ? 'No duplicate icon conflicts.' : '无同名/同图标冲突。'}</p>
                  ) : (
                    batch.conflicts.map(hit => renderHitRow(hit, 'conflict'))
                  )}
                </div>
              </section>

              {/* Column 3: Needs review (default unchecked) */}
              <section class="mv-screenshot-col mv-screenshot-col--review">
                <header class="mv-screenshot-col-head">
                  <h3>
                    {isEn ? 'Needs Review' : '待确认'}
                    {batch.suspectedCameraCapture ? (isEn ? ' · Photo' : ' · 拍屏警示') : ''}
                  </h3>
                  <span class="mv-badge">{batch.needsReview.length}</span>
                </header>
                <div class="mv-screenshot-col-list">
                  {batch.needsReview.length === 0 ? (
                    <p class="mv-screenshot-col-empty">{isEn ? 'No low-confidence items.' : '无低置信度待确认项。'}</p>
                  ) : (
                    batch.needsReview.map(hit => renderHitRow(hit, 'review'))
                  )}
                </div>
              </section>
            </div>
          )}
        </div>

        <footer class="mv-modal-footer mv-screenshot-footer">
          <div class="mv-screenshot-footer-info">
            {hasRun
              ? (isEn ? `${netSelectedIds.length} selected · Additive merge` : `已选 ${netSelectedIds.length} 件待新增 · 合并模式：只增不减`)
              : (isEn ? 'Computed purely in your browser, never uploaded.' : '图片仅在本机浏览器 Canvas/Worker 内计算，绝不上传至任何服务器')}
          </div>
          <div class="mv-screenshot-footer-actions">
            <button type="button" class="mv-btn mv-btn-ghost" onClick={onClose}>
              {isEn ? 'Close' : '关闭'}
            </button>
            <button
              type="button"
              class="mv-btn mv-btn-wax"
              disabled={netSelectedIds.length === 0 || committing || processing}
              onClick={handleCommit}
            >
              {committing
                ? (isEn ? 'Saving...' : '正在入藏…')
                : (isEn ? `Confirm Merge (+${netSelectedIds.length})` : `确认合入 (+${netSelectedIds.length})`)}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
