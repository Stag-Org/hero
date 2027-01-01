import Queue from '../lib/Queue';

const turn = () => new Promise<void>(resolve => setImmediate(resolve));

test.each(['stop', 'willStop', 'already aborted'])(
  'does not start submissions after %s',
  async mode => {
    const controller = new AbortController();
    if (mode === 'already aborted') controller.abort();
    const queue = new Queue('cancel', 1, controller.signal);
    if (mode === 'stop') queue.stop();
    if (mode === 'willStop') queue.willStop();
    const cb = vi.fn(async () => 'work');
    const submission = queue.run(cb).then(
      () => 'ran',
      () => 'canceled',
    );
    try {
      expect(await Promise.race([submission, turn().then(() => 'stuck')])).toBe('canceled');
      expect(cb).not.toHaveBeenCalled();
      expect(queue.size).toBe(0);
    } finally {
      queue.stop();
    }
  },
);

test('busy cancellation rejects late work and notifies idle waiters before reuse', async () => {
  const queue = new Queue('processing', 1);
  queue.idletimeMillis = 1;
  const work = queue.run(() => new Promise<void>(() => {}));
  const idle = vi.fn();
  queue.on('idle', idle);
  queue.willStop();
  queue.stop();
  const late = queue.run(async () => 1).catch(() => 'canceled');
  await expect(work).rejects.toThrow('Canceling Queue Item');
  await turn();
  expect(queue.activeCount).toBe(0);
  expect(idle).toHaveBeenCalledTimes(1);
  expect(await late).toBe('canceled');
  queue.reset();
  expect(await queue.run(async () => 2)).toBe(2);
});
