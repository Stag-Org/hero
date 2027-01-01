import FramesManager from '../lib/FramesManager';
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

function fixture() {
  const nav = history();
  const resources = {
    onBrowserWillRequest: vi.fn(),
    onBrowserRequestFailed: vi.fn(() => ({ id: 17, type: 'Document', request: { url: item } })),
  };
  const page = { tabId: 2, browserContext: { resources, commandMarker: { lastId: 1 } } };
  const manager = Object.assign(Object.create(FramesManager.prototype), {
    page,
    framesById: new Map(),
    onFrameCreatedResourceEventsByFrameId: {},
  });
  const resource = {
    type: 'Document',
    url: new URL(item),
    frameId: 'child',
    browserLoadFailure: 'failed to load',
    browserRequestId: 'req1',
  };
  function attach() {
    const child = { id: 'child', frameId: 7, navigations: nav };
    manager.framesById.set('child', child);
    manager.replayMissedResourceEventsAfterFrameAttached(child);
  }
  return { nav, manager, resource, resources, attach };
}
test.each([true, false])(
  'record a failed document exactly once (request before attachment %s)',
  async early => {
    const { nav, manager, resource, resources, attach } = fixture();
    if (!early) attach();
    manager.onResourceWillBeRequested({
      resource,
      frameId: 'child',
      loaderId: 'req1',
      isDocumentNavigation: true,
    });
    manager.onResourceFailed({ resource });
    if (early) attach();
    expect(resources.onBrowserRequestFailed).toHaveBeenCalledTimes(1);
    expect(resources.onBrowserRequestFailed).toHaveBeenCalledWith(
      2,
      7,
      resource,
      expect.any(Error),
    );
    expect(nav.top?.navigationError?.message).toBe('failed to load');
    await expect(nav.top!.resourceIdResolvable.promise).resolves.toBe(17);
    expect(manager.onFrameCreatedResourceEventsByFrameId.child).toBeUndefined();
  },
);
test('failures without a frame still reach the resource tracker', () => {
  const { manager, resources, resource } = fixture();
  manager.onResourceFailed({ resource: { ...resource, frameId: undefined } });
  expect(resources.onBrowserRequestFailed).toHaveBeenCalledTimes(1);
});
