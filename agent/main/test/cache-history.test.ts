import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import FrameNavigations from '../lib/FrameNavigations';

import FrameNavigationsObserver from '../lib/FrameNavigationsObserver';
import Frame from '../lib/Frame';
const item = 'https://example.org/item';
function history() {
  const frame = {
    frameId: 1,
    page: { tabId: 2, browserContext: { commandMarker: {}, idTracker: { navigationId: 0 } } },
  };
  const logger = { createChild: () => logger, info: vi.fn(), stats: vi.fn(), warn: vi.fn() };
  return new FrameNavigations(frame as any, logger as any);
}
function documentEntry(nav: FrameNavigations, url = item, loader = 'old', resource = 100) {
  const entry = nav.onNavigationRequested('goto', url, 1, loader, loader)!;
  nav.onHttpRequested(url.split('#')[0], 1, '', loader, loader);
  nav.onHttpResponded(loader, url.split('#')[0], loader, 10);
  nav.onResourceLoaded(entry, resource, 200);
  return entry;
}

function fixture() {
  const nav = history();
  const loader = (id: string, url: string) => ({
    id,
    url,
    setNavigationResult: vi.fn(),
    lifecycle: { DOMContentLoaded: 1 },
    markLoaded: vi.fn(),
  });
  const a = documentEntry(nav, item, 'a', 101);
  const b = documentEntry(nav, item + '/other', 'b', 102);
  const frame = Object.assign(Object.create(Frame.prototype), {
    jsPath: { resetDocument: vi.fn() },
    navigations: nav,
    emit: vi.fn(),
    navigationLoadersById: { a: loader('a', item), b: loader('b', item + '/other') },
    activeLoaderId: 'b',
    inPageCounter: 0,
    logger: nav.logger,
  });
  Object.defineProperty(frame, 'page', {
    value: { browserContext: { commandMarker: { lastId: 3 } } },
  });
  const restore = (loaderId: string, url: string) =>
    frame.onNavigated({ id: 'main', loaderId, url }, { type: 'BackForwardCacheRestore' });
  return { frame, nav, restore, a, b };
}
test('look up the original resource when the back-forward cache reuses a loader', async () => {
  const { nav, restore, a, b } = fixture();
  restore('a', item);
  const back = nav.top!;
  expect(back).not.toBe(a);
  expect(back).not.toBe(b);
  await expect(back.resourceIdResolvable.promise).resolves.toBe(101);
  expect(back.finalUrl).toBe(item);
  expect(back.documentNavigationId).toBe(a.id);
  expect(nav.hasLoadStatus(LoadStatus.AllContentLoaded)).toBe(true);
  restore('b', item + '/other');
  await expect(nav.top!.resourceIdResolvable.promise).resolves.toBe(102);
  restore('a', item);
  await expect(nav.top!.resourceIdResolvable.promise).resolves.toBe(101);
});
test('a subsequent fragment inherits the restored document', async () => {
  const { nav, restore, frame, a } = fixture();
  restore('a', item);
  expect(frame.activeLoader.id).toBe('a');
  frame.onNavigatedWithinDocument(item + '#next');
  expect(nav.top?.navigationReason).toBe('inPage');
  expect(nav.top?.documentNavigationId).toBe(a.id);
  await expect(nav.top!.resourceIdResolvable.promise).resolves.toBe(101);
});
test('an unknown loader cannot inherit the intervening page', async () => {
  const { nav } = fixture();
  const unknown = nav.onNavigationRequested('goForwardOrBack', item, 3, 'unknown')!;
  await expect(unknown.resourceIdResolvable.promise).resolves.toBe(-1);
  expect(unknown.documentNavigationId).toBeNull();
});
test('a location wait returns a resource ID from the repository', async () => {
  const { nav, restore } = fixture();
  const observer = new FrameNavigationsObserver(nav);
  const resources = new Map([
    [101, item],
    [102, item + '/other'],
  ]);
  const waiting = observer.waitForLocation('change', { sinceCommandId: 3, timeoutMs: 250 });
  restore('a', item);
  const changed = await waiting;
  const id = await observer.waitForNavigationResourceId(changed);
  expect(resources.get(id!)).toBe(item);
});
