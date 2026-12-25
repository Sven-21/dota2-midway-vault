import type { BatchRecognizeResult, RecognizeProgress, RecognizedHit, RecognizerTemplatePack } from '../../types/schema';
import type { recognizePixels } from './vision';
import type { WorkerInput, WorkerOutput } from './worker';

export { assignWithUnknown, hungarian } from './hungarian';

type Options = { signal?: AbortSignal; onProgress?: (progress: RecognizeProgress) => void };
const abortError = (signal?: AbortSignal) => signal?.reason ?? new DOMException('识别已取消', 'AbortError');

function assertActive(signal?: AbortSignal) {
  if (signal?.aborted) throw abortError(signal);
}

function runWorker(worker: Worker, input: WorkerInput, signal?: AbortSignal): Promise<Awaited<ReturnType<typeof recognizePixels>>> {
  return new Promise((resolve, reject) => {
    const settle = (error: unknown, output?: Awaited<ReturnType<typeof recognizePixels>>) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker.terminate();
      if (output) resolve(output);
      else reject(error);
    };
    const abort = () => settle(abortError(signal));
    const timer = setTimeout(() => settle(new Error('识别 Worker 超时')), 12_000);
    worker.onmessage = ({ data }: MessageEvent<WorkerOutput>) => {
      if ('error' in data) settle(new Error(data.error));
      else settle(undefined, data.result);
    };
    worker.onerror = () => settle(new Error('识别 Worker 不可用'));
    worker.onmessageerror = () => settle(new Error('识别 Worker 响应无法读取'));
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort, { once: true });
    try {
      // Keep one usable pixel buffer for older browsers that reject worker execution.
      worker.postMessage(input);
    } catch (error) {
      settle(error);
    }
  });
}

async function recognizeImage(input: WorkerInput, signal?: AbortSignal) {
  if (typeof Worker !== 'undefined') {
    const { createWorkerFactories } = await import('./workerFactory');
    for (const create of createWorkerFactories()) {
      assertActive(signal);
      try {
        return await runWorker(create(), input, signal);
      } catch {
        assertActive(signal);
      }
    }
  }
  const { recognizePixels: recognize } = await import('./vision');
  return recognize(input.pixels, input.templates, input.fileName, async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    assertActive(signal);
  });
}

export function mergeRecognizedHits(
  hits: readonly RecognizedHit[], collected: ReadonlySet<string>,
): { added: RecognizedHit[]; conflicts: RecognizedHit[] } {
  const added: RecognizedHit[] = [];
  const conflicts: RecognizedHit[] = [];
  const best = new Map<string, RecognizedHit>();
  for (const hit of hits) {
    if (collected.has(hit.id)) continue;
    const previous = best.get(hit.id);
    if (!previous || hit.confidence > previous.confidence) best.set(hit.id, hit);
  }
  for (const hit of hits) {
    if (collected.has(hit.id)) continue;
    if (best.get(hit.id) === hit) {
      added.push(hit);
      best.delete(hit.id);
    } else conflicts.push({ ...hit, reason: '批次中重复识别到同一件纪念品' });
  }
  return { added, conflicts };
}

async function processFiles(files: File[], templates: RecognizerTemplatePack, currentCollected: ReadonlySet<string>,
  { signal, onProgress }: Options): Promise<BatchRecognizeResult> {
  assertActive(signal);
  const { decodeImage } = await import('./image');
  const result: BatchRecognizeResult = {
    added: [], conflicts: [], needsReview: [], failedFiles: [], suspectedCameraCapture: false,
  };
  for (let i = 0; i < files.length; i++) {
    assertActive(signal);
    const file = files[i];
    const progress = (phase: RecognizeProgress['phase'], completed: number) =>
      onProgress?.({ phase, fileName: file.name, completed, total: files.length });
    progress('decode', i);
    try {
      const { pixels, isCamera } = await decodeImage(file, signal);
      progress('recognize', i);
      const recognized = await recognizeImage({ pixels, templates, fileName: file.name }, signal);
      assertActive(signal);
      result.suspectedCameraCapture ||= isCamera || recognized.suspectedCameraCapture;
      result.conflicts.push(...recognized.conflicts);
      result.needsReview.push(...recognized.needsReview);
      if (isCamera) {
        result.needsReview.push(...recognized.added.map(hit => ({ ...hit, reason: '图片带相机标记，请人工确认' })));
      } else result.added.push(...recognized.added);
      if (!recognized.added.length && !recognized.needsReview.length && !recognized.conflicts.length) {
        result.failedFiles.push({ name: file.name, reason: '未定位到可识别的纪念品，请裁剪至网格区域后重试' });
      }
    } catch (error) {
      assertActive(signal);
      result.failedFiles.push({ name: file.name, reason: error instanceof Error ? error.message : '图片处理失败' });
    }
    progress('complete', i + 1);
  }
  const merged = mergeRecognizedHits(result.added, currentCollected);
  return { ...result, added: merged.added, conflicts: [...result.conflicts, ...merged.conflicts] };
}

let queue: Promise<unknown> = Promise.resolve();

export function recognizeSouvenirFiles(files: File[], templates: RecognizerTemplatePack, currentCollected: Set<string>,
  opts: Options = {}): Promise<BatchRecognizeResult> {
  const captured = new Set(currentCollected);
  const task = queue.then(() => processFiles(files, templates, captured, opts));
  queue = task.then(() => {}, () => {});
  return task;
}
