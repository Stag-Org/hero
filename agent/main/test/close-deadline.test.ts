import { createPromise } from '@stag-org/commons/lib/utils';
import Page from '../lib/Page';

function fixture() {
  const page = Object.assign(Object.create(Page.prototype), {
    closePromise: createPromise<void>(),
    isClosed: false,
    isClosing: false,
    waitTimeouts: [],
    logger: { stats: vi.fn() },
    devtoolsSession: { isConnected: () => true, send: vi.fn(async () => undefined) },
  });
  page.didClose = vi.fn(() => {
    page.isClosed = true;
    page.closePromise.resolve();
  });
  return page;
}
function observe(promise: Promise<void>) {
  const done = vi.fn();
  promise.then(
    () => done('closed'),
    err => done(err.message),
  );
  return done;
}
const pending = () => new Promise<void>(() => {});
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
test.each(['stall', 'ignored'])(
  'a close without confirmation rejects at the deadline (%s)',
  async mode => {
    const page = fixture();
    if (mode === 'stall') page.devtoolsSession.send.mockImplementationOnce(pending);
    const done = observe(page.close({ timeoutMs: 50 }));
    const joined = observe(page.close({ timeoutMs: 50 }));
    await vi.advanceTimersByTimeAsync(49);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledWith(expect.stringMatching(/timeout/i));
    expect(joined).toHaveBeenCalledWith(expect.stringMatching(/timeout/i));
    expect(page.isClosed).toBe(false);
    expect(page.didClose).not.toHaveBeenCalled();
    page.devtoolsSession.send.mockImplementationOnce(async () => page.didClose());
    await page.close({ timeoutMs: 100 });
    expect(page.isClosed).toBe(true);
    expect(page.devtoolsSession.send).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  },
);
test('a confirmed close settles even if the protocol reply stalls', async () => {
  const page = fixture();
  page.devtoolsSession.send.mockImplementationOnce(pending);
  const done = observe(page.close({ timeoutMs: 100 }));
  const joined = observe(page.close({ timeoutMs: 10 }));
  await vi.advanceTimersByTimeAsync(10);
  expect(joined).toHaveBeenCalledWith(expect.stringMatching(/timeout/i));
  expect(done).not.toHaveBeenCalled();
  page.didClose();
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledWith('closed');
  expect(page.devtoolsSession.send).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
test('an error fails all callers and a new attempt can close', async () => {
  const page = fixture();
  page.devtoolsSession.send.mockRejectedValueOnce(new Error('close refused'));
  const first = observe(page.close({ timeoutMs: 50 }));
  const second = observe(page.close({ timeoutMs: 50 }));
  await vi.advanceTimersByTimeAsync(1);
  expect(first).toHaveBeenCalledWith('close refused');
  expect(second).toHaveBeenCalledWith('close refused');
  expect(page.isClosed).toBe(false);
  page.devtoolsSession.send.mockImplementationOnce(async () => page.didClose());
  await page.close({ timeoutMs: 100 });
  expect(vi.getTimerCount()).toBe(0);
});
test('a failed fallback does not claim that the target is gone', async () => {
  const page = fixture();
  page.devtoolsSession.send.mockRejectedValueOnce(new Error('Not attached to an active page'));
  page.browserContext = {
    browser: { devtoolsSession: { send: vi.fn().mockRejectedValue(new Error('refused')) } },
  };
  await expect(page.close({ timeoutMs: 50 })).rejects.toThrow('refused');
  expect(page.isClosed).toBe(false);
});
