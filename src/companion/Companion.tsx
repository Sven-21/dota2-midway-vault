import { useEffect, useState } from 'preact/hooks';
import type { FrontProps } from './model';

type FrontComponent = typeof import('./Front').Front;
let ready: FrontComponent | undefined;

/** Load the mobile guide separately so the vault and its saves remain reachable on a failed download. */
export function Companion(props: FrontProps) {
  const [attempt, retry] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(ready ? 'ready' : 'loading');
  useEffect(() => {
    let active = true;
    if (!ready)
      import('./Front')
        .then((module) => {
          ready = module.Front;
          if (active) setStatus('ready');
        })
        .catch(() => {
          if (active) setStatus('failed');
        });
    return () => {
      active = false;
    };
  }, [attempt]);
  const View = ready;
  if (View) return <View {...props} />;
  const en = props.en;
  return (
    <div role="status" class="mv-storage-banner">
      {status === 'failed' ? (
        <>
          <span>
            {en ? 'Guide unavailable. Your collection still works.' : '新界面加载失败，仍可使用原收藏柜。'}
          </span>
          <button
            onClick={() => {
              setStatus('loading');
              retry((i) => i + 1);
            }}
          >
            {en ? 'Retry' : '重试'}
          </button>
          <button onClick={() => props.m.go({ tab: 'collection' })}>{en ? 'Open vault' : '打开收藏柜'}</button>
        </>
      ) : en ? (
        'Opening guides…'
      ) : (
        '正在打开攻略…'
      )}
    </div>
  );
}
