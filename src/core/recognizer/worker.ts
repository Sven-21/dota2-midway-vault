import type { RecognizerTemplatePack } from '../../types/schema';
import { recognizePixels } from './vision';
import type { Pixels } from './vision';

export interface WorkerInput { pixels: Pixels; templates: RecognizerTemplatePack; fileName: string }
export type WorkerOutput = { result: Awaited<ReturnType<typeof recognizePixels>> } | { error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerInput>) => void) | null;
  postMessage(message: WorkerOutput): void;
};
scope.onmessage = async ({ data }) => {
  try {
    const result = await recognizePixels(data.pixels, data.templates, data.fileName);
    scope.postMessage({ result });
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : '图像识别失败' });
  }
};
