import Frame from '../lib/Frame';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';

function fixture() {
  const loader = {
    id: 'doc',
    lifecycle: {} as Record<string, number>,
    navigationResolver: new Resolvable<Error | string>(),
  };
  const frame = Object.assign(new TypedEventEmitter<any>(), {
    navigationLoadersById: { doc: loader },
    waitTimeouts: [],
    waitForNavigationLoader: Frame.prototype.waitForNavigationLoader,
    waitForLifecycleEvent: Frame.prototype.waitForLifecycleEvent,
  });
  return { loader, frame };
}
afterEach(() => vi.useRealTimers());

test.each([false, true])(
  'share one deadline across commitment and load (commit %s)',
  async commit => {
    vi.useFakeTimers();
    const { frame, loader } = fixture();
    let result: Error | undefined;
    const done = frame.waitForLifecycleEvent('load', 'doc', 100).catch(error => {
      result = error;
    });
    if (commit) {
      await vi.advanceTimersByTimeAsync(70);
      loader.navigationResolver.resolve('url');
    }
    await vi.advanceTimersByTimeAsync(commit ? 31 : 101);
    const timedOut = result?.message;
    loader.navigationResolver.resolve('url');
    await vi.advanceTimersByTimeAsync(101);
    await done;
    expect(timedOut).toMatch(/Timeout/);
    expect(frame.listenerCount('frame-lifecycle')).toBe(0);
    expect(frame.waitTimeouts).toEqual([]);
  },
);

test('propagate commitment errors and preserve an already reached load', async () => {
  const { frame, loader } = fixture();
  const fail = new Error('commit failed');
  loader.navigationResolver.resolve(fail);
  await expect(frame.waitForLifecycleEvent('load', 'doc', 100)).rejects.toBe(fail);
  const ready = fixture();
  ready.loader.navigationResolver.resolve('url');
  ready.loader.lifecycle.load = 1;
  await expect(ready.frame.waitForLifecycleEvent('load', 'doc', 100)).resolves.toBeUndefined();
  expect(ready.frame.waitTimeouts).toEqual([]);
});
