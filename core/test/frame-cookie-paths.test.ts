import FrameEnvironment from '../lib/FrameEnvironment';
function setup(url: string, securityOrigin: string) {
  const writes: any[] = [];
  const ctx = {
    getCookies: async (target: URL) =>
      target.pathname.startsWith('/shop/')
        ? [{ name: 'view', domain: 'example.test', path: '/shop', value: 'grid', secure: true }]
        : [],
    addCookies: async (cookies: any[]) => writes.push(...cookies),
  };
  const env = Object.assign(Object.create(FrameEnvironment.prototype), {
    frame: { url, securityOrigin, waitForLoad: async () => {} },
    tab: { session: { requireBrowserContext: () => ctx } },
  });
  return { env, writes };
}
test('page paths are retained during cookie lookup', async () => {
  const { env } = setup('https://example.test/shop/cart', 'https://example.test');
  expect(await env.getCookies()).toMatchObject([{ name: 'view', path: '/shop' }]);
});
test('expiring a named cookie preserves its scope', async () => {
  const { env, writes } = setup('https://example.test/shop/cart', 'https://example.test');
  env.getCookies = async () => [
    { name: 'view', domain: 'example.test', path: '/shop', secure: true },
  ];
  await env.removeCookie('view');
  expect(writes).toMatchObject([
    { name: 'view', path: '/shop', domain: 'example.test', expires: 0, secure: true },
  ]);
});
test('a blank frame with an empty origin returns no cookies', async () => {
  const { env } = setup('about:blank', '');
  expect(await env.getCookies()).toEqual([]);
});
