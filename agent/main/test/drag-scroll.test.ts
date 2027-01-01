import Interactor from '../lib/Interactor';

function fixture() {
  let scrollY = 0;
  const calls: string[] = [];
  let y = 0;
  const mouse = {
    wheel: async ({ deltaY }: { deltaY: number }) => {
      calls.push('wheel');
      scrollY += deltaY;
    },
    move: async (_: number, top: number) => {
      y = top + scrollY;
    },
    down: async () => calls.push('down ' + Math.floor(y / 100)),
    up: async () => calls.push('up ' + Math.floor(y / 100)),
  };
  const frame = {
    logger: { createChild: () => ({}) },
    hooks: {},
    // No DOM is installed in this wheel fixture. Element scrolling must
    // fall back to the wheel when the target cannot be resolved.
    evaluate: async () => false,
    page: { mouse },
    waitForScrollStop: async () => {},
  };
  const interactor = new Interactor(frame as any) as any;
  interactor.viewportSize = { width: 800, height: 800 };
  interactor.getWindowOffset = async () => ({
    scrollX: 0,
    scrollY,
    scrollHeight: 4000,
    scrollWidth: 800,
  });
  interactor.lookupBoundingRect = async ([id]: number[]) => ({
    x: 250,
    y: id * 100 - scrollY,
    width: 20,
    height: 20,
    nodeId: id,
  });
  return { interactor, calls };
}
test('drag from an offscreen source to an offscreen destination', async () => {
  const { interactor, calls } = fixture();
  const groups = await interactor.injectScrollToPositions([
    [{ command: 'clickDown', mousePosition: [15] }],
    [{ command: 'clickUp', mousePosition: [31] }],
  ]);
  await Interactor.defaultPlayInteractions(groups, step =>
    interactor.playInteraction({ isResolved: false }, step),
  );
  expect(calls).toEqual(['wheel', 'down 15', 'wheel', 'up 31']);
});
test('keep visible coordinate presses and positionless releases unchanged', async () => {
  const { interactor } = fixture();
  const groups = [[{ command: 'clickDown', mousePosition: [10, 12] }, { command: 'clickUp' }]];
  expect(await interactor.injectScrollToPositions(groups)).toEqual(groups);
});
test('visible targets require no wheel', async () => {
  const { interactor, calls } = fixture();
  const groups = await interactor.injectScrollToPositions([
    [
      { command: 'clickDown', mousePosition: [2] },
      { command: 'clickUp', mousePosition: [5] },
    ],
  ]);
  await Interactor.defaultPlayInteractions(groups, step =>
    interactor.playInteraction({ isResolved: false }, step),
  );
  expect(calls).toEqual(['down 2', 'up 5']);
});
