import { IJsPath } from '@stag-org/js-path';
import { JsPath } from '../lib/JsPath';

function setup() {
  let live = 7;
  const frame = {
    getContainerOffset: async () => ({ x: 0, y: 0 }),
    page: { installJsPathIntoIsolatedContext: false },
    evaluate: vi.fn(async (script: string) => {
      const [path] = JSON.parse('[' + script.slice(script.indexOf('(') + 1, -1) + ']');
      return { nodePointer: { id: typeof path[0] === 'number' ? path[0] : live } };
    }),
  };
  const path = new JsPath(frame as any, { createChild: () => ({ info: vi.fn() }) } as any);
  return {
    path,
    frame,
    replace(id: number) {
      live = id;
    },
  };
}
const origin = { x: 0, y: 0 };
test('the same redirect is used for receivers and nested arguments without changing the caller', async () => {
  const { path, frame, replace } = setup();
  await path.getNodePointer(['document', 'body']);
  replace(13);
  await path.reloadJsPath([7], origin);
  const input: IJsPath = [
    7,
    ['isSameNode', { $$jsPath: [7, ['closest', { $$jsPath: [7, 'tagName'] }]] }],
  ];
  const saved = JSON.stringify(input);
  await path.getNodePointer(input);
  expect(frame.evaluate.mock.calls.at(-1)![0]).toContain(
    '[13,["isSameNode",{"$$jsPath":[13,["closest",{"$$jsPath":[13,"tagName"]}]]}]',
  );
  expect(JSON.stringify(input)).toBe(saved);
});
test('a reload that resolves the original id removes the obsolete redirect', async () => {
  const { path, replace } = setup();
  await path.getNodePointer(['document', ['querySelector', 'button']]);
  replace(13);
  expect((await path.reloadJsPath([7], origin)).nodePointer?.id).toBe(13);
  replace(7);
  expect((await path.reloadJsPath([7], origin)).nodePointer?.id).toBe(7);
  expect((await path.getNodePointer([7])).nodePointer?.id).toBe(7);
});
