import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import PendingMessages from '../lib/PendingMessages';
it('attaches an independent cancellation stack to each request', async () => {
  const pending = new PendingMessages<void>();
  const a = pending.create();
  const b = pending.create();
  const reason = new CanceledPromiseError('closed');
  const errors = Promise.all([a.promise.catch(x => x), b.promise.catch(x => x)]);
  pending.cancel(reason);
  const [first, second] = await errors;
  expect(first).toBeInstanceOf(CanceledPromiseError);
  expect(first).not.toBe(second);
  expect(first.stack).toContain('CONNECTION');
  expect(first.stack).not.toEqual(second.stack);
  expect(reason.stack).not.toContain('CONNECTION');
});
