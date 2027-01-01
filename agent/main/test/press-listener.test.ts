import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function fixture() {
  const listeners = new Set<unknown>();
  const target = { nodeType: 1, contains: () => false };
  let clickable = false;
  class Path {
    getComputedVisibility() {
      return { isClickable: clickable };
    }
  }
  const context = {
    exports: {},
    Node: { TEXT_NODE: 3 },
    NodeTracker: { getWatchedNodeWithId: () => target },
    ObjectAtPath: Path,
    window: {
      addEventListener(type: string, cb: unknown, options: { capture: boolean }) {
        if (type === 'mousedown' && options.capture) listeners.add(cb);
      },
      removeEventListener(type: string, cb: unknown, capture: boolean) {
        if (type === 'mousedown' && capture) listeners.delete(cb);
      },
    },
  };
  const mouse = runInNewContext(
    readFileSync(require.resolve('../injected-scripts/MouseEvents'), 'utf8') + '\n;MouseEvents',
    context,
  );
  return {
    mouse,
    listeners,
    enable() {
      clickable = true;
    },
  };
}
test('a target rejected by visibility leaves the next press alone', () => {
  const { mouse, listeners } = fixture();
  expect(mouse.listenFor(1, { x: 0, y: 0 }).isClickable).toBe(false);
  expect(listeners.size).toBe(0);
});
test('finishing without a press removes the capturing listener', async () => {
  const { mouse, listeners, enable } = fixture();
  enable();
  mouse.listenFor(1, { x: 0, y: 0 });
  expect(listeners.size).toBe(1);
  await expect(mouse.didTrigger(1)).resolves.toMatchObject({ didClickLocation: false });
  expect(listeners.size).toBe(0);
});
test('replacing a trigger cannot strand a second listener', async () => {
  const { mouse, listeners, enable } = fixture();
  enable();
  mouse.listenFor(1, { x: 0, y: 0 });
  mouse.listenFor(2, { x: 0, y: 0 });
  expect(listeners.size).toBe(1);
  await mouse.didTrigger(2);
  expect(listeners.size).toBe(0);
});
