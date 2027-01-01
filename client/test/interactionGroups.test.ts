import Interactor from '../lib/Interactor';

async function collect(...interactions: any[]): Promise<any[]> {
  const interact = vi.fn();
  await Interactor.run({ interact } as any, interactions);
  return interact.mock.calls[0][0].flat();
}
test('a click without a target leaves the current pointer alone', async () => {
  const [click] = await collect('click');
  expect(click.mousePosition).toBeUndefined();
  const [current] = await collect({ click: null });
  expect(current.mousePosition).toBeUndefined();
});
test('a non-pointer group keeps the prior position', async () => {
  const steps = await collect({ move: [7, 9] }, { waitForMillis: 1 }, 'click');
  expect(steps.at(-1).mousePosition).toEqual([7, 9]);
});
test('keyboard groups use documented order and expand typed arrays', async () => {
  const steps = await collect({ keyUp: 16, type: ['ab', 13], keyDown: 16, keyPress: 65 });
  expect(steps.flatMap(x => x.keyboardCommands)).toEqual([
    { keyCode: 65 },
    { down: 16 },
    { string: 'ab' },
    { keyCode: 13 },
    { up: 16 },
  ]);
});
