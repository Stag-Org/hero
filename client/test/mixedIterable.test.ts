import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import { createSuperNodeList } from '@stag-org/awaited-dom/impl/create';
import '../lib/SetupAwaitedHandler';

test('mixed iterators wrap only the entries reported as node pointers', async () => {
  const execJsPath = vi
    .fn()
    .mockResolvedValueOnce({
      nodePointer: {
        type: 'NodeList',
        id: 40,
        iterableNodePointerIndices: [1],
        iterableItems: ['ready', { id: 41, type: 'HTMLBodyElement' }, 3, null],
      },
    })
    .mockResolvedValueOnce({ value: 'BODY' });
  const list = await createSuperNodeList(new AwaitedPath(null, 'list'), {
    coreFrame: Promise.resolve({ execJsPath }),
  });
  const [text, node, number, missing] = [...list];
  expect([text, number, missing]).toEqual(['ready', 3, null]);
  expect(await node.tagName).toBe('BODY');
  expect(execJsPath.mock.calls[1][0]).toEqual([41, 'tagName']);
});
