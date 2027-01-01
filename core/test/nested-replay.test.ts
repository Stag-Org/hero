import MirrorPage from '@stag-org/hero-timetravel/lib/MirrorPage';
import Tab from '../lib/Tab';

function fixture() {
  function frame(id: string, parentId?: string, node?: number) {
    return {
      id,
      parentId,
      url: 'https://example.test/' + id,
      getFrameElementNodePointerId: async () => node,
      evaluate: async () => id,
    };
  }
  const mainFrame = frame('main');
  const frames = [
    mainFrame,
    frame('left', 'main', 10),
    frame('right', 'main', 20),
    frame('a', 'left', 7),
    frame('b', 'right', 7),
  ];
  const mirrorPage = Object.assign(Object.create(MirrorPage.prototype), {
    page: { mainFrame, frames },
    domRecording: {
      domNodePathByFrameId: { 1: 'main', 2: 'main_10_7', 3: 'main_20_7', 4: 'main_30_7' },
    },
    load: async (_index: number, _options: unknown, fn: () => unknown) => fn(),
    getPaintIndex: () => 0,
    openInContext: async () => {},
  });
  const tab = {
    flushDomChanges: async () => {},
    session: {
      core: { getUtilityContext: async () => ({}) },
      db: { detachedElements: { updateHtml: () => {} } },
      emit: () => {},
    },
    frameEnvironmentsById: new Map([
      [2, { domNodeId: 7 }],
      [3, { domNodeId: 7 }],
      [4, { domNodeId: 7 }],
    ]),
    mirrorPage,
    logger: { warn: () => {} },
  };
  return async (frameId: number) =>
    (await Tab.prototype.getElementHtml.call(tab, { frameId, nodePointerId: 1 } as any)).outerHTML;
}
test('sibling subtrees may reuse the same local node number', async () => {
  const lookup = fixture();
  expect(await lookup(2)).toBe('a');
  expect(await lookup(3)).toBe('b');
});
test('missing ancestors cannot select a node in another subtree', async () => {
  expect(await fixture()(4)).toBeUndefined();
});
test('main document lookups still use the root', async () => {
  expect(await fixture()(1)).toBe('main');
});
