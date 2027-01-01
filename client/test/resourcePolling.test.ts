import Resource from '../lib/Resource';
import { InternalPropertiesSymbol } from '../lib/internal';

function tabWith(waitForResources: any): any {
  const commandQueue = { lastCommandId: 100, appendTrace: vi.fn(), decorateErrorStack: vi.fn() };
  return {
    [InternalPropertiesSymbol]: {
      coreTabPromise: Promise.resolve({ commandQueue, waitForResources }),
    },
  };
}
test('a stopped queue returns the results collected so far', async () => {
  await expect(
    Resource.waitForMany(
      tabWith(async () => null),
      {},
    ),
  ).resolves.toEqual([]);
});
test('a short deadline bounds the poll sent to Core', async () => {
  const wait = vi.fn().mockResolvedValue([{ id: 1 }]);
  await Resource.waitForMany(tabWith(wait), {}, { timeoutMs: 100 });
  expect(wait.mock.calls[0][1].timeoutMs).toBeLessThanOrEqual(100);
});
test('the cursor stays fixed across polls while seen IDs are excluded', async () => {
  const wait = vi
    .fn()
    .mockResolvedValueOnce([{ id: 1 }])
    .mockResolvedValueOnce([{ id: 2 }]);
  await Resource.waitForMany(
    tabWith(wait),
    {
      filterFn: (r, done) => {
        if (r.id === 2) done();
        return true;
      },
    },
    { sinceCommandId: 10 },
  );
  expect(wait.mock.calls[1][1]).toMatchObject({ sinceCommandId: 10, excludeResourceIds: [1] });
});
