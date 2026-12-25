import BlobWorker from './worker.ts?worker&inline';

export const createWorkerFactories = (): Array<() => Worker> => [() => new BlobWorker()];
