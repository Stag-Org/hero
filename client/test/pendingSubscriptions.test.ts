import CoreEventHeap from '../lib/CoreEventHeap';

it('coalesces simultaneous subscriptions and removes the late server listener', async () => {
  let resolve!: (reply: { listenerId: string }) => void;
  const promise = new Promise<{ listenerId: string }>(r => {
    resolve = r;
  });
  const sendRequest = vi.fn().mockReturnValueOnce(promise).mockResolvedValue({});
  const heap = new CoreEventHeap(
    {} as any,
    { sendRequest } as any,
    {} as any,
    { getCurrent: () => [] } as any,
  );
  const fn = vi.fn();
  const a = heap.addListener(null, 'event', fn);
  const b = heap.addListener(null, 'event', fn);
  heap.removeListener(null, 'event', fn);
  resolve({ listenerId: 'late' });
  await Promise.all([a, b]);
  expect(sendRequest.mock.calls.map(([x]) => x.command)).toEqual([
    'Events.addEventListener',
    'Events.removeEventListener',
  ]);
});
