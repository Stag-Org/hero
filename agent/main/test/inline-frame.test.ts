import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import FrameNavigations from '../lib/FrameNavigations';

import Frame from '../lib/Frame';
function history() {
  const frame = {
    frameId: 1,
    page: { tabId: 2, browserContext: { idTracker: { navigationId: 0 } } },
  };
  const logger = { createChild: () => logger, info: vi.fn(), stats: vi.fn(), warn: vi.fn() };
  return new FrameNavigations(frame as any, logger as any);
}

function child() {
  const nav = history();
  const frame = Object.assign(Object.create(Frame.prototype), {
    jsPath: { resetDocument: vi.fn() },
    navigations: nav,
    emit: vi.fn(),
    navigationLoadersById: {},
    defaultLoaderId: 'one',
  });
  function commit(loaderId: string, url = 'about:srcdoc') {
    const loader = { id: loaderId, url, setNavigationResult: vi.fn(), onLifecycleEvent: vi.fn() };
    frame.navigationLoadersById[loaderId] = loader;
    frame.activeLoaderId = loaderId;
    frame.onNavigated({ id: 'sub', loaderId, parentId: 'main', url }, { type: 'Navigation' });
  }
  return { frame, commit, nav };
}
test('inline documents have no HTTP resource and wait for their own load', async () => {
  const { frame, nav, commit } = child();
  commit('one');
  expect(nav.top?.requestedUrl).toBe('about:srcdoc');
  expect(nav.hasLoadStatus(LoadStatus.AllContentLoaded)).toBe(false);
  frame.onLifecycleEvent('load', 42, 'one');
  expect(nav.top?.statusChanges.get(LoadStatus.AllContentLoaded)).toBe(42);
  await expect(nav.top!.resourceIdResolvable.promise).resolves.toBe(-1);
  expect(nav.hasLoadStatus(LoadStatus.JavascriptReady)).toBe(true);
});
test('replace an earlier blank entry on each new srcdoc loader', () => {
  const { nav, commit } = child();
  commit('blank', 'about:blank');
  commit('one');
  commit('one');
  commit('two');
  expect(nav.history.map(x => x.loaderId)).toEqual(['blank', 'one', 'two']);
});
test('an ordinary frame still relies on the network request', () => {
  const { nav, commit } = child();
  commit('remote', 'https://example.org/child');
  expect(nav.top).toBeUndefined();
});

test('document replacement expires both execution context caches', () => {
  const { frame, commit } = child();
  commit('one');
  frame._defaultContextId = Promise.resolve(2);
  frame._isolatedContextId = Promise.resolve(3);
  commit('two');
  expect(frame._defaultContextId).toBeUndefined();
  expect(frame._isolatedContextId).toBeUndefined();
});

test.each(['file:///tmp/doc.html', 'about:srcdoc'])(
  'same-document navigation settles on %s',
  async url => {
    const { frame, commit, nav } = child();
    commit('one', url);
    const logger = { createChild: () => logger, info: vi.fn() };
    Object.assign(frame, { logger, inPageCounter: 0 });
    Object.defineProperty(frame, 'page', {
      value: { browserContext: { commandMarker: { lastId: 2 } } },
    });
    frame.onNavigatedWithinDocument(url + '#anchor');
    expect(frame.activeLoader.isNavigationComplete).toBe(true);
    expect(nav.currentUrl).toBe(url + '#anchor');
    await expect(frame.activeLoader.navigationResolver.promise).resolves.toBe(url + '#anchor');
  },
);
