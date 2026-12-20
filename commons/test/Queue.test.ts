import Queue from '../lib/Queue';
import Resolvable from '../lib/Resolvable';
import { LogEvents } from '../lib/Logger';

test('a queued entry whose timeout passed never runs (#191)', async () => {
  const queue = new Queue('TEST', 1);
  const blocker = new Resolvable<void>();
  const first = queue.run(() => blocker.promise);
  const ran = jest.fn();
  const late = queue.run(async () => ran(), { timeoutMillis: 20 });

  await expect(late).rejects.toThrow();
  blocker.resolve();
  await first;
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(ran).not.toHaveBeenCalled();
  expect(queue.size).toBe(0);
});

test('log subscriptions never share an id (#193)', () => {
  const first = LogEvents.subscribe(() => null);
  const second = LogEvents.subscribe(() => null);
  LogEvents.unsubscribe(first);
  const third = LogEvents.subscribe(() => null);
  expect(new Set([first, second, third]).size).toBe(3);

  const received = jest.fn();
  LogEvents.unsubscribe(third);
  const fourth = LogEvents.subscribe(received);
  // removing an earlier subscriber must not remove a later one
  LogEvents.unsubscribe(first);
  LogEvents.broadcast({ action: 'test' } as any);
  expect(received).toHaveBeenCalledTimes(1);
  LogEvents.unsubscribe(second);
  LogEvents.unsubscribe(fourth);
});
