import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Page from '../lib/Page';
import { DefaultCommandMarker } from '../lib/DefaultCommandMarker';

function fixture(stall = '') {
  const marker = new DefaultCommandMarker({
    logger: { createChild: () => ({ info: vi.fn() }) },
  } as any);
  marker.incrementMark('goto');
  marker.incrementMark('waitForLoad');
  const main = Object.assign(new TypedEventEmitter<any>(), {
    navigations: { initiatedUserAction: undefined as undefined | { startCommandId: number } },
    activeLoader: { id: 'a' },
    navigationsObserver: { waitForNavigationResourceId: async () => undefined },
    url: 'next',
    waitForLoad: vi.fn(async () => {}),
  });
  const send = vi.fn(async (method: string) => {
    if (method === stall) return new Promise(() => {});
    if (method === 'Page.getNavigationHistory')
      return {
        currentIndex: 1,
        entries: [
          { id: 1, url: 'first' },
          { id: 2, url: 'current' },
          { id: 3, url: 'next' },
        ],
      };
    if (method === 'Page.reload') main.activeLoader = { id: 'b' };
    if (method === 'Page.navigateToHistoryEntry' && stall !== 'event')
      queueMicrotask(() => main.emit('frame-navigated', {}));
    return {};
  });
  const page = Object.assign(Object.create(Page.prototype), {
    framesManager: { main },
    devtoolsSession: { send },
    browserContext: { commandMarker: marker },
    waitTimeouts: [],
  });
  return { page, main, marker };
}
afterEach(() => vi.useRealTimers());
test.each(['goBack', 'goForward', 'reload'])(
  '%s marks the action with its own command id',
  async action => {
    const { page, main, marker } = fixture();
    await page[action]({ timeoutMs: 100 });
    expect(main.navigations.initiatedUserAction?.startCommandId).toBe(marker.lastId);
    expect(marker.getStartingCommandIdFor('waitForLocation')).toBe(marker.lastId);
    expect(page.waitTimeouts).toEqual([]);
  },
);
test.each(['Page.getNavigationHistory', 'Page.navigateToHistoryEntry', 'event'])(
  'a stalled %s cannot outlive the history budget',
  async stage => {
    vi.useFakeTimers();
    const { page, main } = fixture(stage);
    let message = '';
    void page.goBack({ timeoutMs: 100 }).catch((error: Error) => {
      message = error.message;
    });
    await vi.advanceTimersByTimeAsync(101);
    expect(message).toMatch(/Timeout/);
    expect(main.listenerCount('frame-navigated')).toBe(0);
    expect(main.waitForLoad).not.toHaveBeenCalled();
    expect(page.waitTimeouts).toEqual([]);
  },
);

test('a forward traversal at the end of history leaves no pending marker or listener', async () => {
  const { page, main } = fixture();
  page.devtoolsSession.send.mockResolvedValueOnce({ entries: [{ id: 1 }], currentIndex: 0 });
  await expect(page.goForward({ timeoutMs: 100 })).resolves.toBe('next');
  expect(main.navigations.initiatedUserAction).toBeUndefined();
  expect(main.listenerCount('frame-navigated')).toBe(0);
  expect(page.waitTimeouts).toEqual([]);
});
test('a retrying command stops after timeout', async () => {
  vi.useFakeTimers();
  const { page } = fixture();
  page.devtoolsSession.send.mockRejectedValue(new Error('Not attached to an active page'));
  const result = page.goForward({ timeoutMs: 95 }).catch((error: Error) => error);
  await vi.advanceTimersByTimeAsync(110);
  expect((await result).message).toMatch(/Timeout/);
  const count = page.devtoolsSession.send.mock.calls.length;
  expect(count).toBeGreaterThan(1);
  await vi.advanceTimersByTimeAsync(100);
  expect(page.devtoolsSession.send).toHaveBeenCalledTimes(count);
});
