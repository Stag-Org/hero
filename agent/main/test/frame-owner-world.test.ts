import Frame from '../lib/Frame';
for (const isolated of [false, true])
  test('use the configured tracker context, isolated = ' + isolated, async () => {
    const resolveDevtoolsNodeId = vi.fn(async (_id: number, world: boolean) =>
      world === isolated ? 'tracked' : undefined,
    );
    const parentFrame = {
      devtoolsSession: { send: async () => ({ backendNodeId: 2 }) },
      resolveDevtoolsNodeId,
    };
    const frame: any = {
      page: { installJsPathIntoIsolatedContext: isolated },
      parentFrame,
      id: 'child',
      logger: { info: vi.fn() },
    };
    expect(await Frame.prototype.getFrameElementDevtoolsNodeId.call(frame)).toBe('tracked');
    expect(resolveDevtoolsNodeId).toHaveBeenCalledWith(2, isolated);
  });
