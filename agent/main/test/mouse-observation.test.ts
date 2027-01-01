import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function fixture() {
  let handler: (event: unknown) => void;
  const parent = { nodeType: 1, contains: (other: unknown) => other === parent };
  const text = { nodeType: 3, parentElement: parent, contains: () => false };
  const scroll = { scrollTop: 12, scrollLeft: 18 };
  const window = {
    addEventListener: (name: string, cb: typeof handler) => {
      if (name === 'mousedown') handler = cb;
    },
    removeEventListener: vi.fn(),
    scrollX: 0,
    scrollY: 0,
  };
  class Path {
    getComputedVisibility() {
      return { isVisible: true };
    }
    static elementFromPoint() {
      return null;
    }
  }
  const frames = new Map<number, () => void>();
  let index = 0;
  const context = {
    exports: {},
    NodeTracker: { getWatchedNodeWithId: () => text, watchNode: () => 8 },
    Node: { TEXT_NODE: 3 },
    ObjectAtPath: Path,
    generateNodePreview: () => '',
    AbortController,
    window,
    document: { scrollingElement: scroll },
    Date,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (cb: () => void) => {
      index += 1;
      frames.set(index, cb);
      return index;
    },
    cancelAnimationFrame: (id: number) => frames.delete(id),
  };
  const mouse = runInNewContext(
    readFileSync(require.resolve('../injected-scripts/MouseEvents'), 'utf8') + '\n;MouseEvents',
    context,
  );
  return {
    mouse,
    parent,
    scroll,
    frames,
    press(target: unknown) {
      const event = {
        target,
        pageX: 2,
        pageY: 3,
        preventDefault: vi.fn(),
        stopImmediatePropagation: vi.fn(),
        stopPropagation: vi.fn(),
      };
      handler(event);
      return event;
    },
  };
}
afterEach(() => vi.useRealTimers());
test('return the current position at the deadline even when frames stop', async () => {
  vi.useFakeTimers();
  const { mouse, scroll, frames } = fixture();
  const done = vi.fn();
  mouse.waitForScrollStop(50).then(done);
  await vi.advanceTimersByTimeAsync(49);
  expect(done).not.toHaveBeenCalled();
  scroll.scrollLeft = 30;
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledWith([30, 12]);
  expect(frames.size).toBe(0);
});
test('stable samples finish early without a pending timer', async () => {
  vi.useFakeTimers();
  const { mouse, frames } = fixture();
  const done = vi.fn();
  mouse.waitForScrollStop(500).then(done);
  for (let i = 0; i < 3; i += 1) {
    const [id, callback] = Array.from(frames.entries())[0];
    frames.delete(id);
    callback();
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(done).toHaveBeenCalledWith([18, 12]);
  expect(vi.getTimerCount()).toBe(0);
});
test.each([true, false])(
  'verify a text click against its measured parent (matches %s)',
  async matches => {
    const { mouse, parent, press } = fixture();
    mouse.listenFor(2, { x: 1, y: 2 });
    const event = press(matches ? parent : {});
    const result = await mouse.didTrigger(2);
    expect(result.didClickLocation).toBe(matches);
    expect(event.preventDefault).toHaveBeenCalledTimes(matches ? 0 : 1);
    expect(result.targetNodeId).toBe(8);
  },
);
