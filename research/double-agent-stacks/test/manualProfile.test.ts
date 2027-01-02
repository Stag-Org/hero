import { manualProfile } from '../scripts/manualProfile';
test.each([true, false])('finalizes a manual collection (success=%s)', async success => {
  const client = {
    createSingleUserAgentIdAssignment: vi.fn(async () => ({ pagesByPlugin: {} })),
    downloadAll: vi.fn(async () => {
      if (!success) throw new Error('download failed');
    }),
    release: vi.fn(async () => {}),
    finish: vi.fn(async () => {}),
  };
  const result = manualProfile('test', client as any, async () => {});
  if (success) await result;
  else await expect(result).rejects.toThrow('download failed');
  expect(client.finish).toHaveBeenCalledTimes(success ? 1 : 0);
  expect(client.release).toHaveBeenCalledTimes(success ? 0 : 1);
  expect((success ? client.finish : client.release).mock.invocationCallOrder[0]).toBeGreaterThan(
    client.downloadAll.mock.invocationCallOrder[0],
  );
});
