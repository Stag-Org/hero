import { getClientRectFnName } from '@stag-org/unblocked-specification/agent/browser/IJsPathFunctions';
import { JsPath } from '../lib/JsPath';

function setup() {
  const offset = { x: 100, y: 200 };
  const frame = {
    page: { installJsPathIntoIsolatedContext: false },
    getContainerOffset: vi.fn(async () => offset),
    evaluate: vi.fn(async (script: string) => {
      const args = JSON.parse('[' + script.slice(script.indexOf('(') + 1, -1) + ']');
      const rect = { x: 5 + (args[1]?.x ?? 0), y: 8 + (args[1]?.y ?? 0) };
      const value = script.includes(getClientRectFnName) ? rect : { boundingClientRect: rect };
      return { nodePointer: { id: 3 }, value };
    }),
  };
  const path = new JsPath(frame as any, { createChild: () => ({}) } as any);
  return { path, frame };
}
test('visibility and its cache use the current frame origin', async () => {
  const { path } = setup();
  const result = await path.getNodeVisibility(['document', 'body']);
  expect(result.boundingClientRect).toEqual({ x: 105, y: 208 });
  expect(path.getLastClientRect(3)).toEqual(result.boundingClientRect);
});
test('pointer rects use the current frame origin unless supplied', async () => {
  const { path, frame } = setup();
  await path.getNodePointer(['document', 'body', [getClientRectFnName]], { x: 1, y: 2 });
  expect(path.getLastClientRect(3)).toEqual({ x: 6, y: 10 });
  expect(frame.getContainerOffset).not.toHaveBeenCalled();
  await path.getNodePointer(['document', 'body', [getClientRectFnName]]);
  expect(path.getLastClientRect(3)).toEqual({ x: 105, y: 208 });
});
