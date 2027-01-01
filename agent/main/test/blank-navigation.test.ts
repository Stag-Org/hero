import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import FrameNavigations from '../lib/FrameNavigations';

import Page from '../lib/Page';
function history() {
  const frame = {
    frameId: 1,
    page: { tabId: 2, browserContext: { idTracker: { navigationId: 0 } } },
  };
  const logger = { createChild: () => logger, info: vi.fn(), stats: vi.fn(), warn: vi.fn() };
  return new FrameNavigations(frame as any, logger as any);
}

function fixture() {
  const nav = history();
  const get = vi.fn();
  const page = Object.assign(Object.create(Page.prototype), {
    browserContext: {
      commandMarker: { lastId: 1 },
      resources: { get, setNavigationConnectTimeoutMs: vi.fn() },
    },
    framesManager: {
      main: {
        navigations: nav,
        navigationsObserver: { waitForNavigationResourceId: vi.fn(async () => 99) },
      },
    },
    waitTimeouts: [],
    navigate: vi.fn().mockResolvedValue({ loaderId: 'empty' }),
  });
  return { page, get, nav };
}
test.each(['about:blank', 'about:blank#here'])('complete a committed %s locally', async url => {
  const { page, get, nav } = fixture();
  await expect(page.goto(url, { timeoutMs: 100 })).resolves.toBeUndefined();
  expect(page.navigate).toHaveBeenCalledOnce();
  expect(get).not.toHaveBeenCalled();
  expect(nav.top?.resourceIdResolvable.isResolved).toBe(true);
  expect(nav.top?.finalUrl).toBe(url);
  expect(nav.hasLoadStatus(LoadStatus.JavascriptReady)).toBe(true);
});
test('preserve ordinary resources with blank in their pathname', async () => {
  const { page, get } = fixture();
  get.mockReturnValue({ id: 99 });
  await expect(page.goto('https://example.org/about:blank', { timeoutMs: 100 })).resolves.toEqual({
    id: 99,
  });
});
test('a navigation error still rejects', async () => {
  const { page, nav } = fixture();
  page.navigate.mockRejectedValueOnce(new Error('unavailable'));
  await expect(page.goto('about:blank', { timeoutMs: 100 })).rejects.toThrow('unavailable');
  expect(nav.top?.resourceIdResolvable.isResolved).toBe(false);
});
