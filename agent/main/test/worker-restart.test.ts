import { EventEmitter } from 'node:events';
import { Worker } from '../lib/Worker';

afterEach(() => vi.restoreAllMocks());
test.each([false, true])('reload updates worker readiness (fails %s)', async fails => {
  const target = Object.assign(new EventEmitter(), { send: vi.fn(async () => {}) });
  const logger = { createChild: () => logger };
  let finish!: (reason?: Error) => void;
  const reload = new Promise<void>((resolve, reject) => {
    finish = err => (err ? reject(err) : resolve());
  });
  // The test also observes the source promise on the old implementation.
  reload.catch(() => {});
  vi.spyOn(Worker.prototype, 'initialize')
    .mockResolvedValueOnce(undefined)
    .mockReturnValueOnce(reload)
    .mockResolvedValueOnce(undefined);
  const worker = new Worker(
    {} as any,
    {} as any,
    target as any,
    logger as any,
    { type: 'worker', targetId: 'test' } as any,
  );
  await worker.isReady;
  const initial = worker.isReady;
  target.emit('Inspector.targetReloadedAfterCrash');
  const error = fails ? new Error('reload canceled') : undefined;
  finish(error);
  expect(worker.isReady).not.toBe(initial);
  expect(await worker.isReady).toBe(error);
  const previous = worker.isReady;
  target.emit('Inspector.targetReloadedAfterCrash');
  expect(worker.isReady).not.toBe(previous);
  await expect(worker.isReady).resolves.toBeUndefined();
  worker.close();
});
