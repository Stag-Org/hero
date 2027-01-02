import TimeoutError from '@stag-org/commons/interfaces/TimeoutError';
import DevtoolsSession from '../lib/DevtoolsSession';

function fixture(reuseId = false) {
  let id = 0;
  const transport = {
    get nextId() {
      return reuseId ? 1 : ++id;
    },
    isClosed: false,
    sendMessage: () => true,
  };
  const queue = new DevtoolsSession(transport as any, 'test', 'test');
  return {
    pending: queue['pendingMessages'],
    submit: (timeoutMs: number) =>
      queue.send('Browser.getVersion', undefined, undefined, { timeoutMs }),
    reply: (messageId: number) =>
      queue.onMessage({ id: messageId, result: { product: 'fixture' } } as any),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test('timeouts release all expired entries without waiting for a reply', async () => {
  const { pending, submit } = fixture();
  const results = Promise.allSettled(Array.from({ length: 8 }, () => submit(10)));
  expect(pending.size).toBe(8);
  await vi.advanceTimersByTimeAsync(10);
  for (const result of await results) {
    expect(result).toMatchObject({ status: 'rejected', reason: expect.any(TimeoutError) });
  }
  expect(pending.size).toBe(0);
});

test('an expired entry cannot remove a different request that is still pending', async () => {
  const { pending, submit, reply } = fixture();
  const first = submit(5).catch(error => error);
  const second = submit(50);
  await vi.advanceTimersByTimeAsync(5);
  expect(await first).toBeInstanceOf(TimeoutError);
  expect([...pending.keys()]).toEqual([2]);
  reply(1);
  expect([...pending.keys()]).toEqual([2]);
  reply(2);
  await expect(second).resolves.toEqual({ product: 'fixture' });
  expect(pending.size).toBe(0);
});

test('a response before the deadline releases the entry immediately', async () => {
  const { pending, submit, reply } = fixture();
  const result = submit(10);
  reply(1);
  await expect(result).resolves.toEqual({ product: 'fixture' });
  expect(pending.size).toBe(0);
  await vi.advanceTimersByTimeAsync(10);
  expect(pending.size).toBe(0);
});

test('a queued timeout handler leaves a replacement with the same id intact', async () => {
  const { pending, submit, reply } = fixture(true);
  const first = submit(5).catch(error => error);
  vi.advanceTimersByTime(5);
  const second = submit(50);
  expect(await first).toBeInstanceOf(TimeoutError);
  expect(pending.size).toBe(1);
  reply(1);
  await expect(second).resolves.toEqual({ product: 'fixture' });
  expect(pending.size).toBe(0);
});
