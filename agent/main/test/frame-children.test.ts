import FramesManager from '../lib/FramesManager';

function tree() {
  const manager = Object.create(FramesManager.prototype);
  const root = {},
    remote = {};
  Object.assign(manager, {
    mainFrameId: 'page',
    devtoolsSession: root,
    frameReadiness: new Map(),
    framesById: new Map(),
    framesByFrameId: new Map(),
    attachedFrameIds: new Set(),
    emit: vi.fn(),
    isolatedCallbacks: { install: vi.fn() },
    domStorageTracker: { track: vi.fn() },
    logger: { warn: vi.fn() },
  });
  function add(id: string, parentId?: string) {
    const frame = {
      id,
      parentId,
      devtoolsSession: parentId && id !== 'sibling' ? remote : root,
      frameId: manager.framesById.size + 1,
      close: vi.fn(),
      onNavigated: vi.fn(),
      onAttached: vi.fn(),
      isOopif: () => id === 'child',
      documentLoaderId: 'old',
      activeLoader: { id: 'old', setNavigationResult: vi.fn() },
    };
    manager.framesById.set(id, frame);
    manager.framesByFrameId.set(frame.frameId, frame);
    manager.attachedFrameIds.add(id);
    return frame;
  }
  add('page');
  const child = add('child', 'page');
  const nested = add('nested', 'child');
  const deep = add('deep', 'nested');
  const sibling = add('sibling', 'page');
  return { manager, root, remote, child, nested, deep, sibling };
}
test.each(['detach', 'navigate'])(
  'retire descendants on %s without removing siblings',
  async action => {
    const { manager, root, remote, child, nested, deep, sibling } = tree();
    if (action === 'detach')
      await manager.onFrameDetached(root, { frameId: 'child', reason: 'remove' });
    else
      await manager.onFrameNavigated(remote, {
        frame: { id: 'child', parentId: 'page', url: 'https://example.org/next', loaderId: 'next' },
      });
    expect(manager.activeFrames.map((x: any) => x.id)).toEqual(
      action === 'detach' ? ['page', 'sibling'] : ['page', 'child', 'sibling'],
    );
    for (const frame of [nested, deep]) {
      expect(manager.framesById.has(frame.id)).toBe(false);
      expect(manager.framesByFrameId.has(frame.frameId)).toBe(false);
      expect(frame.close).toHaveBeenCalledTimes(1);
    }
    expect(sibling.close).not.toHaveBeenCalled();
    if (action === 'navigate') expect(child.close).not.toHaveBeenCalled();
  },
);
test('a process swap and repeated notification for the current loader keep descendants', async () => {
  const { manager, root, remote, nested } = tree();
  await manager.onFrameDetached(root, { frameId: 'child', reason: 'swap' });
  await manager.onFrameNavigated(remote, {
    frame: { id: 'child', parentId: 'page', url: 'https://example.org/a', loaderId: 'old' },
  });
  expect(manager.attachedFrameIds.has('nested')).toBe(true);
  expect(nested.close).not.toHaveBeenCalled();
});
