import Resources from '../lib/Resources';
test('navigation connect budgets apply once to the correct document', () => {
  const resources = new Resources({ logger: { createChild: () => ({}) } } as any);
  const target = new URL('https://example.org/target');
  resources.setNavigationConnectTimeoutMs(target.href, 100);
  const next = (url: URL, type = 'Document') => {
    const request: any = { url, resourceType: type };
    resources.onInitialize(request);
    return request.connectTimeoutMillis;
  };
  expect(next(new URL('https://example.org/other'))).toBeUndefined();
  expect(next(target, 'Image')).toBeUndefined();
  expect(next(target)).toBe(100);
  expect(next(target)).toBeUndefined();
});

test('expired and superseded navigation deadlines cannot affect a later request', () => {
  const resources = new Resources({ logger: { createChild: () => ({}) } } as any);
  const url = new URL('https://example.org/page');
  const discard = resources.setNavigationConnectTimeoutMs(url.href, 100);
  const clear = resources.setNavigationConnectTimeoutMs(url.href + '#here', 200);
  discard();
  const request: any = { url, resourceType: 'Document' };
  resources.onInitialize(request);
  expect(request.connectTimeoutMillis).toBe(200);
  clear();
  resources.setNavigationConnectTimeoutMs(url.href, 100)();
  const next: any = { url };
  resources.onInitialize(next);
  expect(next.connectTimeoutMillis).toBeUndefined();
});
