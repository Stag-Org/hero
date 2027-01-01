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
function canvas() {
  const { window, actions } = replay();
  const rendered: string[] = [];
  actions.replayDomEvent.mockImplementation((event: any, reverse: boolean) => {
    if (reverse) rendered.pop();
    else {
      rendered.push(event.textContent);
      event.previousTextContent = 'mutated';
    }
  });
  const load = (...values: string[]) =>
    window.loadPaintEvents(values.map(textContent => [{ action: 4, textContent }]));
  return { window, load, rendered, actions };
}
test('replace a same-size paint before first seek', () => {
  const { window, load, rendered } = canvas();
  load('a', 'b');
  load('a', 'c');
  window.setPaintIndex(1);
  expect(rendered).toEqual(['a', 'c']);
});
test('insert an earlier paint and seek again without replaying the stable prefix', () => {
  const { window, load, rendered, actions } = canvas();
  load('a', 'c');
  window.setPaintIndex(1);
  actions.replayDomEvent.mockClear();
  load('a', 'b', 'c');
  window.setPaintIndex(2);
  expect(rendered).toEqual(['a', 'b', 'c']);
  expect(actions.replayDomEvent).toHaveBeenCalledTimes(3);
  load('a', 'b', 'c');
  window.setPaintIndex(2);
  expect(actions.replayDomEvent).toHaveBeenCalledTimes(3);
});
test('a late change at the current index is visible on the same seek', () => {
  const { window, load, rendered } = canvas();
  load('a', 'b');
  window.setPaintIndex(1);
  load('a', 'c');
  window.setPaintIndex(1);
  expect(rendered).toEqual(['a', 'c']);
  load('a');
  window.setPaintIndex(0);
  expect(rendered).toEqual(['a']);
});
