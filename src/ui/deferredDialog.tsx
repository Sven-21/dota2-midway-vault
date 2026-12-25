import type { FunctionComponent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Lang } from '../types/schema';

type BaseProps = { open: boolean; onClose: () => void; lang?: Lang; onExportJson?: () => string };

/** Keep the app (and a copy of the save) usable if a chunk is missing on a weak connection. */
export function deferredDialog<P extends BaseProps>(load: () => Promise<FunctionComponent<P>>): FunctionComponent<P> {
  let resolved: FunctionComponent<P> | undefined;
  return function Dialog(props) {
    const [attempt, retry] = useState(0);
    const [failed, setFailed] = useState(false);
    const [, refresh] = useState(0);
    const close = useRef(props.onClose);
    close.current = props.onClose;
    useEffect(() => {
      if (!props.open || resolved) return;
      let alive = true;
      const escape = (event: KeyboardEvent) => { if (!resolved && event.key === 'Escape') close.current(); };
      window.addEventListener('keydown', escape);
      load().then(component => {
        resolved = component;
        if (alive) refresh(n => n + 1);
      }).catch(() => { if (alive) setFailed(true); });
      return () => { alive = false; window.removeEventListener('keydown', escape); };
    }, [props.open, attempt]);
    if (!props.open) return null;
    const Component = resolved;
    if (Component) return <Component {...props} />;
    const en = props.lang === 'en';
    return (
      <div class="mv-modal-backdrop">
        <section class="mv-modal mv-modal-body" role="dialog" aria-modal="true" aria-label={en ? 'Load tool' : '加载工具'}>
          <p role="status">{failed ? (en ? 'Could not load this tool. Check the connection.' : '工具加载失败，请检查网络。')
            : (en ? 'Opening…' : '正在打开…')}</p>
          {failed && props.onExportJson && <>
            <p>{en ? 'Copy the save before leaving.' : '离开前可先全选复制存档。'}</p>
            <textarea class="mv-backup-textarea" aria-label="JSON" value={props.onExportJson()} readOnly onFocus={e => e.currentTarget.select()} />
          </>}
          <div class="mv-backup-actions">
            {failed && <button class="mv-btn mv-btn-primary" onClick={() => { setFailed(false); retry(n => n + 1); }}>{en ? 'Retry' : '重试'}</button>}
            <button class="mv-btn mv-btn-ghost" onClick={props.onClose}>{en ? 'Close' : '关闭'}</button>
          </div>
        </section>
      </div>
    );
  };
}
