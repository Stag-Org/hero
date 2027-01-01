import FramesManager from '../lib/FramesManager';

test('an initial page tree keeps the root while attaching every descendant', () => {
  const manager = Object.create(FramesManager.prototype);
  const root = { id: 'page' };
  const child = { id: 'child', parentId: 'page' };
  const nested = { id: 'nested', parentId: 'child' };
  const sibling = { id: 'sibling', parentId: 'page' };
  const session = {};
  Object.assign(manager, {
    devtoolsSession: session,
    attachedFrameIds: new Set(),
    framesById: new Map(),
    recordFrame: (_: unknown, frame: { id: string }) => manager.framesById.set(frame.id, frame),
  });
  manager.recurseFrameTree(session, {
    frame: root,
    childFrames: [{ frame: child, childFrames: [{ frame: nested }] }, { frame: sibling }],
  });
  expect(manager.main).toBe(root);
  expect([...manager.attachedFrameIds]).toEqual(['page', 'child', 'nested', 'sibling']);
  expect(manager.framesById.get('nested')).toBe(nested);
  manager.recurseFrameTree({}, { frame: { id: 'other', parentId: 'page' } });
  expect(manager.main).toBe(root);
  expect(manager.attachedFrameIds.has('other')).toBe(true);
});
