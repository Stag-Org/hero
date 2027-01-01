import DetachedElement from '../lib/DetachedElement';
import CoreFrameEnvironment from '../lib/CoreFrameEnvironment';

test('missing captured html is reported explicitly', () => {
  expect(() => DetachedElement.load(null as any)).toThrow(/outerHTML/);
});
function fakeFrame(): CoreFrameEnvironment {
  return {
    coreTab: {
      waitForState: async (state: any) => {
        let result: Promise<boolean>;
        state.all((value: Promise<boolean>, expected = true) => {
          result = value.then(v => v === expected);
        });
        if (!(await result!)) throw new Error('state not reached');
      },
    },
    getNodePointer: async () => null,
    waitForElement: CoreFrameEnvironment.prototype.waitForElement,
  } as any;
}
test('combined visible and clickable waits require clickability', async () => {
  const node = { $isVisible: Promise.resolve(true), $isClickable: Promise.resolve(false) };
  await expect(
    fakeFrame().waitForElement(node as any, { waitForClickable: true, waitForVisible: true }),
  ).rejects.toThrow('state not reached');
});
test('a missing ancestor counts as hidden while other errors propagate', async () => {
  const node = {
    get $isVisible() {
      return Promise.reject(new TypeError("Cannot read properties of null (reading 'child')"));
    },
  };
  await expect(
    fakeFrame().waitForElement(node as any, { waitForHidden: true }),
  ).resolves.toBeNull();
  await expect(
    fakeFrame().waitForElement({ $isVisible: Promise.reject(new Error('disconnected')) } as any, {
      waitForHidden: true,
    }),
  ).rejects.toThrow('disconnected');
});
