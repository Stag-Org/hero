import FlowCommands from '../lib/FlowCommands';

function setup(): FlowCommands {
  return new FlowCommands({
    commandQueue: { runOutOfBand: vi.fn(), setCommandMetadata: vi.fn(), failedCommandFor: vi.fn() },
    shouldRetryFlowHandlers: async () => false,
  } as any);
}
test('zero retries still runs the initial command', async () => {
  const flow = await setup().create(async () => 42, undefined, [], { maxRetries: 0 });
  await expect(flow.run()).resolves.toBe(42);
});
test('the active parent is the innermost flow', async () => {
  const flows = setup();
  const outer = await flows.create(async () => {}, undefined, []);
  outer.isRunning = true;
  const inner = await flows.create(async () => {}, undefined, []);
  inner.isRunning = true;
  const leaf = await flows.create(async () => {}, undefined, []);
  expect(leaf.parentId).toBe(inner.id);
});
test('replayed loops use fresh callbacks and one slot per occurrence', async () => {
  const flows = setup();
  let attempt = 0;
  const output: string[] = [];
  const outer = await flows.create(
    async () => {
      attempt++;
      for (const i of [1, 2]) {
        const value = attempt + ':' + i;
        const flow = await flows.create(async () => value, undefined, []);
        output.push(flow.id + '=' + (await flow.run()));
      }
      if (attempt === 1) {
        outer.isFlowStateChanged = true;
        throw new Error('retry');
      }
    },
    undefined,
    [],
  );
  await outer.run();
  expect(output).toEqual(['2=1:1', '3=1:2', '2=2:1', '3=2:2']);
});

test('retry numbers increase once per attempt', async () => {
  const attempts: number[] = [];
  const flow = await setup().create(
    async () => {
      attempts.push(flow.retryNumber);
      if (attempts.length < 3) {
        flow.isFlowStateChanged = true;
        throw new Error('retry');
      }
    },
    undefined,
    [],
    { maxRetries: 2 },
  );
  await flow.run();
  expect(attempts).toEqual([0, 1, 2]);
});
