import { EventEmitter } from 'node:events';
import Core from '@stag-org/hero-core';
import * as helpers from '../helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  helpers.needsClosing.length = 0;
});
function wait() {
  vi.useFakeTimers();
  const listener = Object.assign(new EventEmitter(), {
    stop: vi.fn((result: unknown): boolean => listener.emit('resolved', result)),
  });
  const frame = { id: 1, tab: { addDomStateListener: () => listener } };
  const pending = helpers.waitForElement(['document', 'body'], frame as any);
  return { listener, pending };
}
test('a timeout fails the test and releases the listener', async () => {
  const { listener, pending } = wait();
  vi.advanceTimersByTime(30000);
  await expect(pending).rejects.toThrow(/timeout/i);
  expect(listener.stop).toHaveBeenCalledTimes(1);
  expect(listener.listenerCount('updated')).toBe(0);
});
test('a closed tab cancels the wait before its deadline', async () => {
  const { listener, pending } = wait();
  const observed = pending.catch(error => error);
  listener.stop({ didMatch: false });
  await vi.advanceTimersByTimeAsync(0);
  expect(await Promise.race([observed, Promise.resolve('pending')])).toBeInstanceOf(Error);
  expect(vi.getTimerCount()).toBe(0);
});
test('a match stops once even after more updates', async () => {
  const { listener, pending } = wait();
  listener.emit('updated', { visibility: { value: { nodeExists: false } } });
  expect(listener.stop).not.toHaveBeenCalled();
  const result = { visibility: { value: { nodeExists: true } } };
  listener.emit('updated', result);
  await pending;
  listener.emit('updated', result);
  expect(listener.stop).toHaveBeenCalledTimes(1);
  expect(listener.stop).toHaveBeenCalledWith({ didMatch: true });
  expect(vi.getTimerCount()).toBe(0);
});
test('cleanup waits for siblings and keeps a failed closer for final teardown', async () => {
  const shutdown = vi.spyOn(Core, 'shutdown').mockResolvedValue(undefined);
  const retry = vi
    .fn()
    .mockRejectedValueOnce(new Error('failed removal'))
    .mockResolvedValue(undefined);
  const sibling = vi.fn();
  const final = vi.fn();
  helpers.onClose(retry);
  helpers.onClose(async () => {
    await Promise.resolve();
    sibling();
  });
  helpers.onClose(final, true);
  await expect(helpers.afterEach()).rejects.toThrow(/failed removal/);
  expect(sibling).toHaveBeenCalledOnce();
  expect(final).not.toHaveBeenCalled();
  await helpers.afterAll();
  expect(retry).toHaveBeenCalledTimes(2);
  expect(sibling).toHaveBeenCalledOnce();
  expect(final).toHaveBeenCalledOnce();
  expect(shutdown).toHaveBeenCalledOnce();
});
test('Core shuts down even when final cleanup fails', async () => {
  const shutdown = vi.spyOn(Core, 'shutdown').mockResolvedValue(undefined);
  helpers.onClose(async () => {
    throw new Error('final failure');
  }, true);
  await expect(helpers.afterAll()).rejects.toThrow(/final failure/);
  expect(shutdown).toHaveBeenCalledOnce();
});
