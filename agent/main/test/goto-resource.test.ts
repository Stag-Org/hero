import FrameNavigations from '../lib/FrameNavigations';

import FrameNavigationsObserver from '../lib/FrameNavigationsObserver';
import Resources from '../lib/Resources';
import Page from '../lib/Page';

const item = 'https://example.org/item';
function history() {
  const frame = {
    frameId: 1,
    page: { tabId: 2, browserContext: { idTracker: { navigationId: 0 } } },
  };
  const logger = { createChild: () => logger, info: vi.fn(), stats: vi.fn(), warn: vi.fn() };
  return new FrameNavigations(frame as any, logger as any);
}

test('a delayed request event can create another record for the replacement loader', async () => {
  const nav = history();
  const observer = new FrameNavigationsObserver(nav);
  const page = Object.create(Page.prototype);
  const resources = { setNavigationConnectTimeoutMs: vi.fn(), get: (id: number) => id };
  Object.assign(page, {
    framesManager: { main: { navigations: nav, navigationsObserver: observer } },
    browserContext: { commandMarker: { lastId: 1 }, resources },
    waitTimeouts: [],
    navigate: async (url: string) => {
      nav.onHttpRequested(item + '/canceled', 0, '', 'r0', 'l0');
      nav.onHttpRequested(url, 1, '', 'r1', 'l1');
      nav.onResourceLoaded(nav.top!, 11, 200);
      return { loaderId: 'l1' };
    },
  });
  await expect(page.goto(item, { timeoutMs: 500 })).resolves.toBe(11);
});

test('the response arriving after the second goto can still resolve the first', () => {
  const nav = history();
  const first = nav.onNavigationRequested('goto', item, 1, 'l1', 'r1')!;
  nav.onNavigationRequested('goto', item + '/other', 2, undefined);
  expect(nav.pendingResourceId('r1', item, item)).toBe(first);
});

test.each(['later', 'redirect', 'fragment', 'failed'])(
  'goto keeps its own resource (%s)',
  async scenario => {
    const nav = history();
    const observer = new FrameNavigationsObserver(nav);
    const page = Object.create(Page.prototype);
    const resources = { setNavigationConnectTimeoutMs: vi.fn(), get: (id: number) => id };
    Object.assign(page, {
      framesManager: { main: { navigations: nav, navigationsObserver: observer } },
      browserContext: { commandMarker: { lastId: 1 }, resources },
      waitTimeouts: [],
      navigate: async (url: string) => {
        if (scenario === 'fragment') {
          nav.onNavigationRequested('inPage', url, 1, 'hash');
        } else {
          nav.onHttpRequested(url, 1, '', 'r1', 'l1');
          if (scenario === 'redirect') nav.onHttpRequested(item + '/final', 1, url, 'r1', 'l1');
          nav.onResourceLoaded(
            nav.top!,
            11,
            200,
            scenario === 'failed' ? new Error('failed first') : undefined,
          );
        }
        const later = nav.onNavigationRequested('goto', item + '/two', 2, 'l2', 'r2')!;
        nav.onResourceLoaded(later, 22, 200);
        return { loaderId: scenario === 'fragment' ? undefined : 'l1' };
      },
    });
    if (scenario === 'fragment') {
      const initial = nav.onNavigationRequested('goto', item, 0, 'l0')!;
      nav.onResourceLoaded(initial, 10, 200);
    }
    const result = page.goto(item + (scenario === 'fragment' ? '#one' : ''), { timeoutMs: 500 });
    if (scenario === 'failed') await expect(result).rejects.toThrow('failed first');
    else await expect(result).resolves.toBe(scenario === 'fragment' ? 10 : 11);
  },
);

function resourceTracker() {
  return new Resources({
    logger: { createChild: vi.fn() },
    pagesByTabId: new Map([
      [1, {}],
      [2, {}],
    ]),
  } as any);
}

test('browser completion updates the matching redirect hop only', () => {
  const tracker = resourceTracker();
  const hops = [item, item + '/next'].map((url, id) => ({
    id,
    tabId: 1,
    request: { url },
    response: {} as { browserLoadedTime?: number },
  }));
  for (const hop of hops) tracker.trackBrowserRequestToResourceId('chain', hop as any);
  for (const index of [1, 0]) {
    expect(
      tracker.onBrowserResourceLoaded(1, {
        url: new URL(hops[index].request.url),
        browserRequestId: 'chain',
        browserLoadedTime: 100 + index,
      } as any),
    ).toBe(true);
  }
  expect(hops.map(hop => hop.response.browserLoadedTime)).toEqual([100, 101]);
});

test('navigation errors ignore other tabs, subresources and unrelated URLs', async () => {
  const tracker = resourceTracker();
  tracker.isCollecting = false;
  tracker.onWebsocketHandshake(2, { browserRequestId: 'other' } as any);
  tracker.onWebsocketHandshake(1, { browserRequestId: 'own' } as any);
  const error = Object.assign(new Error('unavailable'), { code: 'ERR_UPSTREAM_PROXY_CONNECT' });
  const fail = (browserRequestId: string, url: string, resourceType = 'Document') =>
    (tracker as any).onMitmError({
      error,
      request: { browserRequestId, request: { url }, resourceType },
    });
  fail('other', item);
  fail('own', item + '/other');
  fail('own', item, 'Image');
  fail('unknown', item);
  const page = Object.assign(Object.create(Page.prototype), {
    tabId: 1,
    framesManager: { main: { id: 'frame' } },
    browserContext: { resources: tracker },
    devtoolsSession: { send: async () => ({ errorText: 'net::ERR_ABORTED' }) },
  });
  await expect(page.navigate(item)).rejects.toThrow('net::ERR_ABORTED');
  expect(tracker.getUpstreamProxyErrorSince(0, item, 1)).toBeUndefined();
  fail('own', item);
  expect(tracker.getUpstreamProxyErrorSince(0, item + '#section', 1)).toBe(error);
  expect(tracker.getUpstreamProxyErrorSince(Infinity, item, 1)).toBeUndefined();
});
