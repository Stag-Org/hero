import { inspect } from 'node:util';
import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import { createSuperNodeList, createSuperElement } from '@stag-org/awaited-dom/impl/create';
import CoreFrameEnvironment from '../lib/CoreFrameEnvironment';

it('can refresh a consumed collection without yielding another turn', async () => {
  let calls = 0;
  const execJsPath = vi.fn(async () => ({
    nodePointer: {
      type: 'NodeList',
      id: 42,
      iterableItems: [++calls],
      iterableIsNodePointers: false,
    },
  }));
  const list = await createSuperNodeList(new AwaitedPath(null, 'list'), {
    coreFrame: Promise.resolve({ execJsPath }),
  });
  expect([...list]).toEqual([1]);
  expect([...(await list)]).toEqual([2]);
  expect(execJsPath).toHaveBeenCalledTimes(2);
});

it('elements returned by a wait can be awaited for a fresh snapshot', async () => {
  const pointer = (value: number) => ({
    type: 'HTMLSelectElement',
    id: 13,
    iterableItems: [value],
    iterableIsNodePointers: false,
  });
  const frame = Object.assign(Object.create(CoreFrameEnvironment.prototype), {
    coreTab: { waitForState: async () => {} },
    getNodePointer: async () => pointer(1),
    execJsPath: vi.fn().mockResolvedValue({ nodePointer: pointer(2) }),
  }) as CoreFrameEnvironment;
  const element = createSuperElement(new AwaitedPath(null, 'select'), {
    coreFrame: Promise.resolve(frame),
  });
  const select = await frame.waitForElement(element, { waitForVisible: true });
  expect([...select!]).toEqual([1]);
  await new Promise(resolve => setImmediate(resolve));
  expect([...(await select!)]).toEqual([2]);
  expect(frame.execJsPath).toHaveBeenCalledTimes(1);
});

it('serializes inspected elements without reading remote DOM properties', async () => {
  const execJsPath = vi
    .fn()
    .mockResolvedValue({ nodePointer: { id: 5, type: 'HTMLInputElement', preview: '<input>' } });
  const field = await createSuperElement(new AwaitedPath(null, 'field'), {
    coreFrame: Promise.resolve({ execJsPath }),
  });
  inspect(field);
  execJsPath.mockClear();
  const saved = JSON.parse(JSON.stringify(field));
  await new Promise(resolve => setImmediate(resolve));
  expect(execJsPath).not.toHaveBeenCalled();
  expect(saved).toEqual({ id: 5, type: 'HTMLInputElement', preview: '<input>' });
});
