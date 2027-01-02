import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import FrameNavigations from '../lib/FrameNavigations';

const item = 'https://example.org/item';
function history() {
  const frame = {
    frameId: 1,
    page: { tabId: 2, browserContext: { idTracker: { navigationId: 0 } } },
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

test.each(['/items', '/item?other', '/item/sub'])(
  'separate a new document at %s with a fragment',
  async path => {
    const nav = history();
    documentEntry(nav);
    nav.onLoadStatusChanged(LoadStatus.AllContentLoaded, item, 'old', 15);
    const url = 'https://example.org' + path;
    const current = documentEntry(nav, url + '#intro', 'new', 101);
    const hash = nav.onNavigationRequested('inPage', url + '#part', 2, undefined)!;
    expect(hash.documentNavigationId).toBe(current.id);
    await expect(hash.resourceIdResolvable.promise).resolves.toBe(101);
    expect(nav.hasLoadStatus(LoadStatus.AllContentLoaded)).toBe(false);
  },
);
test('retain the resource for a fragment of the same document', async () => {
  const nav = history();
  const first = documentEntry(nav);
  nav.onNavigationRequested('goto', item + '#one', 2, undefined);
  const next = nav.onNavigationRequested('inPage', item + '#two', 3, undefined)!;
  expect(next.documentNavigationId).toBe(first.id);
  await expect(next.resourceIdResolvable.promise).resolves.toBe(100);
});
test.each([true, false])(
  'start a new request after a same-document change (reload %s)',
  async reload => {
    const nav = history();
    documentEntry(nav);
    nav.onLoadStatusChanged(LoadStatus.AllContentLoaded, item, 'old', 15);
    const previous = nav.onNavigationRequested('inPage', item + '/1', 2, undefined)!;
    if (reload) nav.initiatedUserAction = { startCommandId: 3, reason: 'reload' };
    const target = reload ? item + '/1' : item + 's';
    nav.onHttpRequested(target, 4, '', 'new', 'new');
    const next = nav.top!;
    expect(next).not.toBe(previous);
    expect(next.startCommandId).toBe(reload ? 3 : 4);
    expect(next.navigationReason).toBe(reload ? 'reload' : undefined);
    expect(nav.initiatedUserAction).toBeUndefined();
    expect(nav.hasLoadStatus(LoadStatus.AllContentLoaded)).toBe(false);
    expect(next.resourceIdResolvable.isResolved).toBe(false);
    nav.onHttpResponded('new', target, 'new', 20);
    nav.onResourceLoaded(next, 101, 200);
    await expect(previous.resourceIdResolvable.promise).resolves.toBe(100);
    await expect(next.resourceIdResolvable.promise).resolves.toBe(101);
  },
);
test.each([false, true])('only adjust recorded milestones (load already fired %s)', loaded => {
  const nav = history();
  documentEntry(nav);
  nav.onLoadStatusChanged(LoadStatus.DomContentLoaded, item, 'old', 11);
  if (loaded) nav.onLoadStatusChanged(LoadStatus.AllContentLoaded, item, 'old', 12);
  const hash = nav.onNavigationRequested('inPage', item + '#anchor', 2, undefined)!;
  nav.adjustInPageLocationChangeTime(hash, 20);
  expect(hash.statusChanges.get(LoadStatus.DomContentLoaded)).toBe(20);
  expect(hash.statusChanges.get(LoadStatus.AllContentLoaded)).toBe(loaded ? 20 : undefined);
});
test('match first paint from the page including its hash against the response URL', () => {
  const nav = history();
  const doc = documentEntry(nav, item + '#one');
  nav.onDomPaintEvent('FirstContentfulPaint', item + 's#one', 19, true);
  expect(doc.statusChanges.has(LoadStatus.JavascriptReady)).toBe(false);
  nav.onDomPaintEvent('FirstContentfulPaint', item + '#one', 20, true);
  expect(doc.statusChanges.get(LoadStatus.JavascriptReady)).toBe(20);
});
test('look past a pending entry without matching URLs and respect explicit IDs', () => {
  const nav = history();
  const first = nav.onNavigationRequested('goto', item + '#one', 1, 'a', 'a')!;
  const second = nav.onNavigationRequested('goto', item + 's', 2, undefined)!;
  expect(nav.pendingResourceId('a', item, undefined)).toBe(first);
  expect(nav.pendingResourceId('b', item, undefined)).toBeNull();
  expect(nav.pendingResourceId('a', item, undefined, 'wrong')).toBeNull();
  expect(nav.pendingResourceId('b', item + 's', undefined)).toBe(second);
  nav.onResourceLoaded(first, 1, 200);
  expect(nav.pendingResourceId('a', item, undefined)).toBeNull();
});
