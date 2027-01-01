import Frame from '../lib/Frame';
test('a transient owner lookup error permits the next frame operation to retry', async () => {
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValue({ backendNodeId: 1 });
  const frame: any = {
    id: 'child',
    logger: { info: vi.fn() },
    parentFrame: { devtoolsSession: { send }, resolveDevtoolsNodeId: async () => 'node' },
  };
  const lookup = () => Frame.prototype.getFrameElementDevtoolsNodeId.call(frame);
  expect(await lookup()).toBeUndefined();
  expect(await lookup()).toBe('node');
  expect(send).toHaveBeenCalledTimes(2);
});
