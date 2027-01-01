import Timer from '../lib/Timer';
import Resolvable from '../lib/Resolvable';
import TypedEventEmitter from '../lib/TypedEventEmitter';

afterEach(() => vi.useRealTimers());

test('disabled timers have no elapsed deadline', () => {
  const timer = new Timer(0);
  expect(timer.timeout).toBeNull();
  expect(timer.isExpired()).toBe(false);
  expect(() => timer.throwIfExpired()).not.toThrow();
});

test('teardown can cancel zero-timeout waits and clear unregisters only its own timer', async () => {
  const registry: NonNullable<ConstructorParameters<typeof Timer>[1]> = [];
  const first = new Timer(0, registry);
  const second = new Timer(0, registry);
  const waiting = first.waitForPromise(new Promise(() => {}), 'ignored');
  second.clear();
  expect(registry).toHaveLength(1);
  const error = new Error('teardown');
  Timer.expireAll(registry, error);
  expect(first.isResolved()).toBe(true);
  expect(second.isResolved()).toBe(false);
  await expect(waiting).rejects.toBe(error);
  expect(registry).toHaveLength(0);
});

test('a zero-duration Resolvable and event wait last until completion', async () => {
  vi.useFakeTimers();
  const deferred = new Resolvable<number>(0);
  const events = new TypedEventEmitter<{ ready: number }>();
  const event = events.waitOn('ready', undefined, 0);
  const results = Promise.allSettled([deferred.promise, event]);
  await vi.advanceTimersByTimeAsync(60_000);
  deferred.resolve(3);
  events.emit('ready', 4);
  expect(await results).toEqual([
    { status: 'fulfilled', value: 3 },
    { status: 'fulfilled', value: 4 },
  ]);
});
test('a positive timeout still rejects', async () => {
  vi.useFakeTimers();
  const deferred = new Resolvable<number>(10, 'deadline');
  const check = expect(deferred.promise).rejects.toThrow('deadline');
  await vi.advanceTimersByTimeAsync(10);
  await check;
});
test('adopts a custom thenable once and caches that same value', async () => {
  let calls = 0;
  const deferred = new Resolvable<number>();
  deferred.resolve({
    then(resolve: (n: number) => void) {
      resolve(++calls);
    },
  } as unknown as PromiseLike<number>);
  expect(await deferred.promise).toBe(1);
  await Promise.resolve();
  expect(calls).toBe(1);
  expect(deferred.resolved).toBe(1);
});
