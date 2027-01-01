import TimeoutError from '../interfaces/TimeoutError';
import Queue from '../lib/Queue';

test('a primitive rejection releases its slot and settles the caller', async () => {
  const queue = new Queue('rejection', 1);
  const failed = queue.run(async () => {
    throw 'stopped';
  });
  const next = queue.run(async () => 42);
  await expect(failed).rejects.toThrow('stopped');
  await expect(next).resolves.toBe(42);
});

test('drops an entry whose timeout expired while it waited, without running it (#191)', async () => {
  const queue = new Queue('TEST', 1);
  let releaseFirst!: () => void;
  const first = queue.run(() => new Promise<void>(resolve => (releaseFirst = resolve)));

  let didRunExpired = false;
  const expired = queue.run(
    async () => {
      didRunExpired = true;
    },
    { timeoutMillis: 20 },
  );
  await expect(expired).rejects.toBeInstanceOf(TimeoutError);

  const third = queue.run(() => Promise.resolve('third'));
  releaseFirst();
  await first;
  await expect(third).resolves.toBe('third');

  expect(didRunExpired).toBe(false);
  expect(queue.size).toBe(0);
  expect(queue.activeCount).toBe(0);
});

test('increasing capacity starts queued tasks without another enqueue', async () => {
  const queue = new Queue('capacity', 1);
  let unblock!: () => void;
  const first = queue.run(
    () =>
      new Promise<void>(resolve => {
        unblock = resolve;
      }),
  );
  const second = queue.run(async () => 2);
  queue.concurrency = 2;
  try {
    expect(await second).toBe(2);
  } finally {
    unblock();
  }
  await first;
});

test('reset cancels active work and preserves priority order for new entries', async () => {
  const queue = new Queue('restart', 1);
  const active = queue.run(() => new Promise<void>(() => {}));
  queue.reset();
  await expect(active).rejects.toThrow('Canceling Queue Item');
  const order: number[] = [];
  await Promise.all(
    [10, 9, 1, 4, 6, 9].map(priority =>
      queue.run(
        async () => {
          order.push(priority);
        },
        { priority },
      ),
    ),
  );
  expect(order).toEqual([10, 9, 9, 6, 4, 1]);
});
