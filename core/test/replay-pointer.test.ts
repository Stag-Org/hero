import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('replay clears frame highlights, maps buttons and recomputes layout on resize', () => {
  const postMessage = vi.fn();
  const listeners: Record<string, Function> = {};
  const nodes: Record<string, any> = {};
  let top = 20;
  class Element {
    tagName = 'BODY';
    isConnected = true;
    style: Record<string, string> = {};
    classList = { toggle: vi.fn() };
    appendChild = vi.fn();
    attachShadow() {
      return this;
    }
    getBoundingClientRect() {
      return { top, left: 0 };
    }
  }
  const target = new Element();
  const window: any = {
    scrollX: 0,
    scrollY: 0,
    selfFrameIdPath: 'main',
    getNodeById: () => target,
    addEventListener: (name: string, fn: Function) => {
      listeners[name] = fn;
    },
  };
  const document = {
    addEventListener: vi.fn(),
    querySelectorAll: () => [{ contentWindow: { postMessage } }],
    createElement: (name: string) => {
      nodes[name] = new Element();
      return nodes[name];
    },
  };
  runInNewContext(readFileSync(require.resolve('../injected-scripts/interactReplayer'), 'utf8'), {
    window,
    document,
    Element,
    exports: {},
  });
  window.setInteractionDisplay(true, false, false);
  window.replayInteractions(undefined, {
    frameIdPath: 'main',
    targetNodeId: 1,
    pageX: 1,
    pageY: 4,
    offsetY: 5,
    buttons: 1,
  });
  expect(postMessage).toHaveBeenCalledWith({ action: 'clear-highlight' }, '*');
  const pointer = nodes['hero-mouse-pointer'];
  expect(pointer.classList.toggle).toHaveBeenCalledWith('button-1', true);
  expect(pointer.style.top).toBe('25px');
  top = 50;
  listeners.resize();
  expect(pointer.style.top).toBe('55px');
});
