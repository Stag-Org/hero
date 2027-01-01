import Resolvable from '@stag-org/commons/lib/Resolvable';
import CoreCommandQueue from '../lib/CoreCommandQueue';
import CallsiteLocator from '../lib/CallsiteLocator';

test.each([true, false])(
  'holds later frame reads until recovery finishes (retry: %s)',
  async retry => {
    const sent: string[] = [];
    let updated = false;
    const queue = new CoreCommandQueue(
      { sessionId: 'test', tabId: 1 },
      {
        sendRequest: async ({ command, retryNumber }: any) => {
          sent.push(command);
          if (command === 'click') {
            if (!retryNumber) throw new Error('retry click');
            updated = true;
          }
          return updated;
        },
      } as any,
      null,
      new CallsiteLocator(),
    );
    const child = queue.createSharedQueue({ sessionId: 'test', tabId: 1, frameId: 2 });
    const entered = new Resolvable<void>();
    const release = new Resolvable<void>();
    queue.registerCommandRetryHandlerFn(async () => {
      entered.resolve();
      await release;
      await child.run('dismiss');
      return retry;
    });
    const click = queue.run('click').catch(error => error.message);
    const read = child.run('read');
    await entered;
    await new Promise(resolve => setImmediate(resolve));
    const before = [...sent];
    release.resolve();
    const [result, value] = await Promise.all([click, read]);
    expect(before).toEqual(['click']);
    expect(result).toBe(retry ? true : 'retry click');
    expect(value).toBe(retry);
    expect(sent).toEqual(
      retry ? ['click', 'dismiss', 'click', 'read'] : ['click', 'dismiss', 'read'],
    );
  },
);

test('stopping during a handler prevents a late retry after reset', async () => {
  const sendRequest = vi.fn().mockRejectedValueOnce(new Error('failed')).mockResolvedValue(true);
  const queue = new CoreCommandQueue(null, { sendRequest } as any, null, new CallsiteLocator());
  const entered = new Resolvable<void>();
  const release = new Resolvable<void>();
  queue.registerCommandRetryHandlerFn(async () => {
    entered.resolve();
    await release;
    return true;
  });
  const pending = queue.run('first').catch(error => error.message);
  await entered;
  queue.stop(new Error('shutdown'));
  queue.reset();
  release.resolve();
  const result = await pending;
  await new Promise(resolve => setImmediate(resolve));
  expect(result).toBe('shutdown');
  expect(sendRequest).toHaveBeenCalledTimes(1);
  await expect(queue.run('later')).resolves.toBe(true);
});
