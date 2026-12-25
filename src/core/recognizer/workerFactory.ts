import DedicatedWorker from './worker.ts?worker';
import BlobWorker from './worker.ts?worker&inline';

export const createWorkerFactories = (): Array<() => Worker> => [
  () => new DedicatedWorker(),
  () => new BlobWorker(),
];
