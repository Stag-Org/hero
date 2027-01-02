import { EventEmitter } from 'node:events';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import BrowserContext from '../lib/BrowserContext';
import { Worker } from '../lib/Worker';

afterEach(() => vi.restoreAllMocks());

test.each(['explicit', 'disconnected', 'synchronous'])('notify worker close once (%s)', mode => {
  vi.spyOn(Worker.prototype, 'initialize').mockResolvedValue(undefined);
  const context = Object.assign(Object.create(BrowserContext.prototype), {
    workersById: new Map(),
    events: new EventSubscriber(),
    emit: vi.fn(),
  });
  const target = new EventEmitter();
  const send = vi.fn(async () => {
    if (mode === 'synchronous') target.emit('disconnected');
  });
  Object.assign(target, { send });
  const logger = { createChild: () => logger };
  const worker = new Worker(
    context,
    {} as any,
    target as any,
    logger as any,
    { targetId: 'worker1', type: 'worker' } as any,
  );
  context.onWorkerAttached(worker);
  const onClose = vi.fn();
  worker.on('close', onClose);
  expect(context.workersById.get('worker1')).toBe(worker);
  if (mode === 'disconnected') target.emit('disconnected');
  else worker.close();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(context.workersById.has('worker1')).toBe(false);
  target.emit('disconnected');
  worker.close();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(mode === 'disconnected' ? 0 : 1);
  expect(target.listenerCount('disconnected')).toBe(0);
});

test('detaching an earlier session keeps the replacement worker indexed', () => {
  const context = Object.assign(Object.create(BrowserContext.prototype), {
    workersById: new Map(),
    events: new EventSubscriber(),
    emit: vi.fn(),
  });
  const old = Object.assign(new EventEmitter(), { id: 'shared' });
  const current = Object.assign(new EventEmitter(), { id: 'shared' });
  context.onWorkerAttached(old);
  context.onWorkerAttached(current);
  old.emit('close');
  expect(context.workersById.get('shared')).toBe(current);
  current.emit('close');
  expect(context.workersById.has('shared')).toBe(false);
});

test('evaluation fails without sending a command if worker startup never settles', async () => {
  vi.useFakeTimers();
  try {
    const send = vi.fn();
    const worker = Object.assign(Object.create(Worker.prototype), {
      isReady: Promise.resolve(),
      beforeScriptPause: new Promise(() => {}),
      devtoolsSession: { send },
    });
    const failed = expect(worker.evaluate('1')).rejects.toThrow('Worker startup did not complete');
    await vi.advanceTimersByTimeAsync(30001);
    await failed;
    expect(send).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});
