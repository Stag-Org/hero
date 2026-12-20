import TimeoutError from '../interfaces/TimeoutError';
import Queue from '../lib/Queue';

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
