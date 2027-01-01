import { EventEmitter } from 'node:events';
import MirrorPage from '../lib/MirrorPage';
function fixture() {
  const network = { close: vi.fn() } as any;
  const mirror = new MirrorPage(network, { documents: [], paintEvents: [] } as any, false, false);
  const page = () =>
    Object.assign(new EventEmitter(), {
      close: vi.fn(async () => {}),
      reset: vi.fn(async () => {}),
      addNewDocumentScript: vi.fn(async () => {}),
      setNetworkRequestInterceptor: vi.fn(async () => {}),
      mainFrame: { evaluate: vi.fn(async () => {}) },
    });
  return { page, mirror, network };
}
test('script failure rejects every opener, does not signal open, and allows retry', async () => {
  const { mirror, page } = fixture();
  const opened = vi.fn();
  mirror.on('open', opened);
  const first = page(),
    second = page();
  first.addNewDocumentScript.mockRejectedValueOnce(new Error('install'));
  const ctx = {
    newPage: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second),
  } as any;
  const results = await Promise.allSettled([
    mirror.openInContext(ctx, 's'),
    mirror.openInContext(ctx, 's'),
  ]);
  expect(results.map(r => r.status)).toEqual(['rejected', 'rejected']);
  expect(opened).not.toHaveBeenCalled();
  expect(first.close).toHaveBeenCalledTimes(1);
  await mirror.openInContext(ctx, 's');
  expect(mirror.page).toBe(second);
  expect(opened).toHaveBeenCalledTimes(1);
});
test('a page creation failure does not poison future opens', async () => {
  const { mirror, page } = fixture();
  const ctx = {
    newPage: vi.fn().mockRejectedValueOnce(new Error('create')).mockResolvedValueOnce(page()),
  } as any;
  await expect(mirror.openInContext(ctx, 's')).rejects.toThrow('create');
  await mirror.openInContext(ctx, 's');
  expect(ctx.newPage).toHaveBeenCalledTimes(2);
});
test('a closed page can be opened again', async () => {
  const { mirror, page } = fixture();
  const ctx = { newPage: vi.fn(async () => page()) } as any;
  await mirror.openInContext(ctx, 's');
  await mirror.close();
  await mirror.openInContext(ctx, 's');
  expect(ctx.newPage).toHaveBeenCalledTimes(2);
});
test('closing one mirror leaves the shared network available', async () => {
  const { network, mirror } = fixture();
  await mirror.close();
  expect(network.close).not.toHaveBeenCalled();
});
