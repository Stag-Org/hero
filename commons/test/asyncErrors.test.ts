import * as Path from 'path';
import { getSourcedir } from '../lib/dirUtils';
import Queue from '../lib/Queue';
import TypedEventEmitter from '../lib/TypedEventEmitter';

test('source discovery stops at the root without a build directory', () => {
  expect(getSourcedir('.', 'no-such-build-root')).toBeNull();
  expect(getSourcedir(Path.parse(process.cwd()).root)).toBeNull();
});

test.each([true, false])('iterator reports the job error even when paused (%s)', async paused => {
  const queue = new Queue<number>();
  const iter = queue.toGenerator();
  const first = iter.next();
  if (paused) {
    await queue.run(async () => 1);
    expect((await first).value).toBe(1);
  }
  const error = new Error('job failed');
  const check = paused ? null : expect(first).rejects.toBe(error);
  await queue
    .run(async () => {
      throw error;
    })
    .catch(() => null);
  if (check) await check;
  else await expect(iter.next()).rejects.toBe(error);
  expect(queue.listenerCount('run-error')).toBe(0);
});

test('rejected listeners reach the error handler', async () => {
  const emitter = new TypedEventEmitter<{ tick: void; error: Error }>();
  const error = new Error('listener failed');
  const observed = new Promise<Error>(resolve => emitter.on('error', resolve));
  emitter.on('tick', async () => {
    throw error;
  });
  emitter.emit('tick');
  await expect(observed).resolves.toBe(error);
});

test('breaking out of a queue iterator releases subscriptions without an external emitter', async () => {
  const queue = new Queue<number>();
  const stopped = vi.spyOn(queue, 'stop');
  const consume = (async () => {
    for await (const value of queue.toGenerator()) {
      expect(value).toBe(42);
      break;
    }
  })();
  await queue.run(async () => 42);
  await consume;
  for (const name of ['run-completed', 'run-error', 'idle', 'stopped'] as const) {
    expect(queue.listenerCount(name)).toBe(0);
  }
  expect(stopped).toHaveBeenCalledTimes(1);
});
