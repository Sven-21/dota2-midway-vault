import { PrivacyDetails } from './PrivacyDetails';
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { copyTextSafe } from '../core/share';
import { downloadBackup, readBackup, shareableBackup } from '../core/backup';
import type { BatchSavePatch, ImportPreview, Lang, SaveState, StorageMode } from '../types/schema';

export interface BackupProps {
  state: SaveState;
  lang?: Lang;
  storageMode: StorageMode;
  shareCode: string;
  onPreviewImport: (raw: string) => ImportPreview;
  onCommitImport: (preview: ImportPreview, mode: 'merge' | 'replace') => Promise<void>;
  onExportJson: () => string;
  onRetryStorage: () => Promise<void>;
}

const counts = (patch: BatchSavePatch, en: boolean): string => {
  const labels = en
    ? ['Heroes', 'N5', 'Clears', 'Antiques', 'Souvenirs', 'Pins']
    : ['已拥有', 'N5', '通关', '古董', '纪念品', '置顶'];
  const keys: (keyof BatchSavePatch)[] = ['ownedHeroes', 'n5Heroes', 'clearedHeroes', 'antiques', 'souvenirs', 'pins'];
  return keys.map((key, i) => patch[key]?.length ? labels[i] + ' ' + patch[key]!.length : '').filter(Boolean).join(' · ') || '0';
};

export function BackupPanel(props: BackupProps): JSX.Element {
  const { state, lang, storageMode, onPreviewImport, onCommitImport, onExportJson, shareCode } = props;
  const en = lang === 'en';
  const localFile = location.protocol === 'file:';
  const [raw, setRaw] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState('');
  const [exportNote, setExportNote] = useState('');
  const [manualCopy, setManualCopy] = useState('');
  const [offlineReady, setOfflineReady] = useState(document.documentElement.dataset.offlineReady === 'true');
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [protectionNote, setProtectionNote] = useState('');
  const json = onExportJson();
  const file = useMemo(() => shareableBackup(json), [json]);
  const previewRef = useRef<HTMLDivElement>(null);
  const serial = useRef(0);
  const isTemporary = storageMode === 'memory_only';
  const level: Record<StorageMode, string> = en
    ? { idb: 'Saved in this browser', idb_only: 'Primary save only', ls_fallback: 'Backup storage only', memory_only: 'Unsaved · keep this page open' }
    : { idb: '已保存在本机浏览器', idb_only: '主存档可用，备用副本写入失败', ls_fallback: '仅备用存档可用', memory_only: '仅本页有效，请先备份再离开' };

  useEffect(() => {
    const ready = () => setOfflineReady(true);
    window.addEventListener('midway:offline-ready', ready);
    if (!localFile && typeof navigator.storage?.persisted === 'function' && typeof navigator.storage.persist === 'function') {
      void navigator.storage.persisted().then(setPersistent).catch(() => {});
    }
    return () => { serial.current++; window.removeEventListener('midway:offline-ready', ready); };
  }, [localFile]);

  useEffect(() => {
    if (preview) previewRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [preview, confirming]);

  const protect = async () => {
    try {
      const granted = await navigator.storage.persist();
      setPersistent(granted);
      if (granted) { setProtectionNote(''); return; }
    } catch { /* best effort */ }
    setProtectionNote(en ? 'Browser declined. Keep a JSON backup.' : '浏览器未授予保护，请保留 JSON 备份。');
  };

  const copy = async (text: string) => {
    const ok = await copyTextSafe(text);
    setManualCopy(ok ? '' : text);
    setExportNote(ok ? (en ? 'Copied. Paste into a private note.' : '已复制，请粘贴到自己的备忘录。')
      : (en ? 'Select and copy the text below.' : '请长按下方文本，全选复制。'));
  };
  const download = () => {
    try {
      downloadBackup(json);
      setExportNote(en ? 'Check Downloads or Files. If missing, use Copy JSON.' : '已请求下载。请在“文件”或下载列表确认，找不到就用“复制文本”。');
    } catch { void copy(json); }
  };
  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: en ? 'Vault backup' : '奇珍藏馆存档' });
      setExportNote(en ? 'Check the destination for your file.' : '请在所选位置确认文件已保存。');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setExportNote(en ? 'Sharing unavailable. Use Download or Copy JSON.' : '系统分享不可用，请下载或复制文本。');
    }
  };
  const clearPreview = () => { setConfirming(false); setPreview(null); setNotice(''); };
  const check = (value: string) => {
    clearPreview();
    const next = onPreviewImport(value.trim());
    if (!next.ok && en) setPreview({ ok: false, error: 'Invalid backup or code. Check the season, file format and complete text.' });
    else setPreview(next);
  };
  const pickFile = async (input: HTMLInputElement) => {
    const selected = input.files?.[0];
    input.value = '';
    if (!selected || busy) return;
    const request = ++serial.current;
    clearPreview();
    setRaw('');
    setBusy(true);
    try {
      const text = await readBackup(selected);
      if (request !== serial.current) return;
      setRaw(text);
      check(text);
    } catch (error) {
      if (request !== serial.current) return;
      const tooLarge = (error as Error).message === 'TOO_LARGE';
      setNotice(tooLarge ? (en ? 'Choose a file under 2 MB.' : '文件超过 2 MB。')
        : (en ? 'Select an exported JSON file, or paste its contents.' : '无法读取。请选择导出的 JSON 文件，或粘贴备份文本。'));
    } finally { if (request === serial.current) setBusy(false); }
  };
  const commit = async (mode: 'merge' | 'replace') => {
    if (!preview?.ok || busy) return;
    if (mode === 'replace' && (!confirming || preview.source !== 'json')) { setConfirming(true); return; }
    setBusy(true);
    try {
      await onCommitImport(preview, mode);
      setRaw('');
      clearPreview();
      setExportNote('');
      setManualCopy('');
      setNotice(mode === 'merge' ? (en ? 'Merged. Existing entries kept.' : '已合并，原有收藏全部保留。')
        : (en ? 'Replaced from the JSON file.' : '已按 JSON 备份恢复。'));
    } catch (error) {
      clearPreview();
      setNotice((error as Error).message === 'STALE_PREVIEW'
        ? (en ? 'Your save changed. Preview again.' : '本地进度刚有变化，请重新预览。')
        : (en ? 'Restore failed. Check your backup.' : '恢复失败，请检查备份。'));
    } finally { setBusy(false); }
  };

  return (
    <div class="mv-backup-panel">
      <section class={`mv-save-health ${isTemporary ? 'is-temporary' : ''}`} role={isTemporary ? 'alert' : 'status'}>
        <strong>{level[storageMode]}</strong>
        <span>{counts(state, en) === '0' ? (en ? 'No entries yet' : '还没有收藏记录') : counts(state, en)}</span>
        <p>{localFile
          ? (en ? 'Moving or renaming this file can open a separate save. Export first.' : '移动、重命名或替换离线文件，可能读不到原档。更新前请先导出。')
          : (en ? 'WeChat, browsers and devices keep separate saves. Clearing site data or ending private browsing may erase progress.'
            : '微信、Safari、Chrome 与不同设备各存一份。清理网站数据或关闭无痕窗口可能丢档。')}</p>
        {storageMode !== 'idb' && <button type="button" class="mv-btn mv-btn-ghost" onClick={() => void props.onRetryStorage()}>{en ? 'Retry save' : '重试保存'}</button>}
        <div class="mv-save-health-meta">
          {(localFile || offlineReady) && <span>{en ? 'Offline app ready' : '可离线打开'}</span>}
          {persistent === true && <span>{en ? 'Persistent storage granted' : '已获浏览器存储保护'}</span>}
          {persistent === false && <button type="button" class="mv-link-btn" onClick={protect}>{en ? 'Request persistent storage' : '申请浏览器存储保护'}</button>}
        </div>
        {protectionNote && <p>{protectionNote}</p>}
      </section>
      <PrivacyDetails en={en} />
      <section class="mv-backup-section">
        <h3>{en ? 'Back up this collection' : '备份到文件或备忘录'}</h3>
        <p class="mv-backup-tip">{en ? 'JSON includes your collection, pins and nickname. Keep it private.' : 'JSON 包含收藏、置顶和海报昵称，请自己保管。'}</p>
        <div class="mv-backup-actions">
          <button type="button" class="mv-btn mv-btn-primary" onClick={download}>{en ? 'Download JSON' : '下载 JSON'}</button>
          {file && <button type="button" class="mv-btn mv-btn-ghost" onClick={share}>{en ? 'Save / share file' : '存到文件 / 分享'}</button>}
          <button type="button" class="mv-btn mv-btn-ghost" onClick={() => void copy(json)}>{en ? 'Copy JSON' : '复制文本'}</button>
        </div>
        {exportNote && <div class="mv-backup-notice" role="status">{exportNote}</div>}
        {manualCopy && <textarea class="mv-backup-textarea" aria-label={en ? 'Copy manually' : '手动复制'} readOnly value={manualCopy} onFocus={e => e.currentTarget.select()} />}
      </section>
      <section class="mv-backup-section">
        <h3>{en ? 'Restore on this device' : '在这里恢复进度'}</h3>
        <div class="mv-backup-actions">
          <label class="mv-btn mv-btn-ghost mv-backup-file">
            {en ? 'Choose JSON file' : '选择 JSON 文件'}
            <input type="file" accept=".json,application/json,text/plain" disabled={busy} onChange={e => void pickFile(e.currentTarget)} />
          </label>
          <span class="mv-backup-tip">{en ? 'Preview before saving' : '选完先看差异，不会自动写入'}</span>
        </div>
        <textarea class="mv-backup-textarea" rows={2} maxLength={2000000} value={raw} disabled={busy}
          aria-label={en ? 'Paste backup' : '粘贴备份'} autoComplete="off" spellcheck={false}
          placeholder={en ? 'Or paste your JSON, code or link' : '也可粘贴自己的备份文本、短码或链接'}
          onInput={e => { clearPreview(); setRaw(e.currentTarget.value); }} />
        <div class="mv-backup-actions">
          <button type="button" class="mv-btn mv-btn-ghost" disabled={!raw.trim() || busy} onClick={() => check(raw)}>{en ? 'Preview changes' : '预览差异'}</button>
          {raw && <button type="button" class="mv-link-btn" disabled={busy} onClick={() => { setRaw(''); clearPreview(); }}>{en ? 'Clear' : '取消导入'}</button>}
        </div>
        <div ref={previewRef} aria-live="polite">
          {preview && !preview.ok && <p class="mv-opendota-inline-error" role="alert">{preview.error}</p>}
          {preview?.ok && <div class="mv-backup-preview">
            <strong>{preview.source === 'json' ? (en ? 'JSON backup' : 'JSON 备份') : (en ? 'Code · merge only' : '短码 · 仅支持合并')}</strong>
            <p>{en ? 'New' : '新增'} +{preview.addedCount}　{counts(preview.added, en)}</p>
            <p>{en ? 'Only on this device' : '本机独有'} {preview.removedCount}　{counts(preview.removed, en)}</p>
            {preview.source === 'json' && preview.state.nickname !== state.nickname &&
              <p>{en ? 'Nickname' : '昵称'}　{state.nickname || '—'} → {preview.state.nickname || '—'}{state.nickname ? (en ? ' (replace only)' : '（仅覆盖时更改）') : ''}</p>}
            <div class="mv-backup-actions">
              <button type="button" class="mv-btn mv-btn-primary" disabled={busy} onClick={() => void commit('merge')}>{en ? 'Merge' : '仅新增合并'} +{preview.addedCount}</button>
              {preview.source === 'json' && !confirming && <button type="button" class="mv-link-btn" disabled={busy} onClick={() => setConfirming(true)}>{en ? 'Replace…' : '覆盖恢复…'}</button>}
            </div>
            {confirming && <div class="mv-confirm-replace" role="alert">
              <p>{en ? `Replace nickname and collection, removing ${preview.removedCount} local entries? Export your current save first.`
                : `覆盖昵称和收藏，将移除 ${preview.removedCount} 项本机独有记录。建议先下载当前备份。`}</p>
              <div class="mv-backup-actions">
                <button type="button" class="mv-btn mv-btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>{en ? 'Cancel' : '取消'}</button>
                <button type="button" class="mv-btn mv-btn-danger" disabled={busy} onClick={() => void commit('replace')}>{en ? 'Confirm replace' : '确认覆盖'}</button>
              </div>
            </div>}
          </div>}
          {notice && <div class="mv-backup-notice" role="status">{notice}</div>}
        </div>
      </section>
      <details class="mv-backup-section">
        <summary>{en ? '54-character collection code' : '54 字符对卡短码'}</summary>
        <p class="mv-backup-tip">{en ? 'Includes shared goals only. Use JSON to keep pins, nickname and extra items.' : '只含对卡范围内的进度。置顶、昵称和额外藏品请用 JSON 保存。'}</p>
        <div class="mv-backup-code-box"><code class="mv-backup-code">{shareCode}</code></div>
        <button type="button" class="mv-btn mv-btn-ghost" onClick={() => void copy(shareCode)}>{en ? 'Copy code' : '复制短码'}</button>
      </details>
    </div>
  );
}
