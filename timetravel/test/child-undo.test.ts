import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
function replay(readyState = 'complete', waitForFramesReady = true) {
  const listeners: Record<string, Function> = {};
  const addEventListener = (key: string, fn: Function) => {
    listeners[key] = fn;
  };
  const document = { readyState, addEventListener };
  const actions = { onFrameModifiedCallbacks: [] as Function[], replayDomEvent: vi.fn() };
  const window: any = {
    waitForFramesReady,
    isMainFrame: true,
    addEventListener,
    DomActions: actions,
  };
  runInNewContext(readFileSync(require.resolve('../injected-scripts/domReplayer'), 'utf8'), {
    exports: {},
    document,
    window,
    setTimeout: vi.fn(),
  });
  return { window, actions, document, listeners };
}
test('reverse in a child uses local history across separate structured clones', () => {
  const { window, actions, listeners } = replay();
  window.isMainFrame = false;
  window.parent = {};
  const send = (changes: any[], isReverse = false) =>
    listeners.message({
      source: window.parent,
      data: {
        action: 'dom',
        recipientFrameIdPath: 'main_3',
        events: { changes: structuredClone(changes), isReverse },
      },
    });
  let title = 'original';
  actions.replayDomEvent.mockImplementation((change: any, reverse: boolean) => {
    if (reverse) title = change.previousAttributes?.title;
    else {
      change.previousAttributes = { title };
      title = change.attributes.title;
    }
  });
  const makeChange = (next: string) => ({
    frameIdPath: 'main_3',
    nodeId: 4,
    action: 4,
    attributes: { title: next },
  });
  const first = makeChange('middle'),
    second = makeChange('last');
  send([first, second]);
  expect(title).toBe('last');
  send([second], true);
  expect(title).toBe('middle');
  send([first], true);
  expect(title).toBe('original');
  send([first]);
  expect(title).toBe('middle');
});
test('reversing a removal reuses the parent captured in the receiving frame', () => {
  const { window, actions, listeners } = replay();
  window.isMainFrame = false;
  window.parent = {};
  const local = { nodeId: 8, action: 3, frameIdPath: 'main_1' };
  actions.replayDomEvent.mockImplementation((change: any, reverse: boolean) => {
    if (!reverse) change.previousParentNodeId = 42;
  });
  for (const isReverse of [false, true])
    listeners.message({
      source: window.parent,
      data: {
        action: 'dom',
        recipientFrameIdPath: 'main_1',
        events: { changes: [structuredClone(local)], isReverse },
      },
    });
  expect(actions.replayDomEvent).toHaveBeenLastCalledWith(
    expect.objectContaining({ previousParentNodeId: 42 }),
    true,
  );
});
