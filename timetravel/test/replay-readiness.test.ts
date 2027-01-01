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
import MirrorPage from '../lib/MirrorPage';
import { EventEmitter } from 'node:events';
test('the installed mirror script registers the frame callback during construction', async () => {
  const mirror = new MirrorPage({} as any, { paintEvents: [], documents: [] } as any, false, false);
  const window: any = { addEventListener: vi.fn() };
  const page = Object.assign(new EventEmitter(), {
    setNetworkRequestInterceptor: async () => {},
    addNewDocumentScript: async (script: string) => {
      runInNewContext(script, { window, document: { readyState: 'loading' } });
    },
  });
  await mirror.attachToPage(page as any, 'id');
  expect(window.DomActions.onFrameModifiedCallbacks).toHaveLength(1);
});
test('a style update preserves a child’s readiness', () => {
  const { window, actions, listeners } = replay();
  const child = { postMessage: vi.fn() };
  const frame = { contentWindow: child, isConnected: true };
  window.getNodeById = () => frame;
  const modified = actions.onFrameModifiedCallbacks[0];
  modified(frame, { nodeId: 1, action: 2 });
  listeners.message({ source: child, data: { action: 'ready' } });
  modified(frame, { nodeId: 1, action: 4, attributes: { style: 'display:block' } });
  window.applyDomChanges([{ frameIdPath: 'main_1', action: 2, nodeId: 2 }]);
  expect(child.postMessage).toHaveBeenCalledOnce();
});
for (const initial of ['loading', 'interactive'])
  test('deliver paints starting at ' + initial, () => {
    const { window, document, actions, listeners } = replay(initial);
    window.loadPaintEvents([[{ action: 2 }]]);
    window.setPaintIndex(0);
    if (initial === 'loading') {
      expect(actions.replayDomEvent).not.toHaveBeenCalled();
      document.readyState = 'interactive';
      listeners.DOMContentLoaded();
    }
    expect(actions.replayDomEvent).toHaveBeenCalledOnce();
  });
