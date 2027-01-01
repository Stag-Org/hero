import BrowserContext from '../lib/BrowserContext';
import Resources from '../lib/Resources';

function scope() {
  const context = Object.create(BrowserContext.prototype) as BrowserContext;
  const send = vi.fn();
  Object.assign(context, { sendWithBrowserDevtoolsSession: send });
  return { context, send };
}

test('host-only and path restrictions prevent disclosure to sibling URLs', async () => {
  const { context, send } = scope();
  const host = {
    name: 'preference',
    domain: 'example.test',
    path: '/shop',
    value: 'blue',
    expires: -1,
  };
  const shared = { ...host, domain: '.example.test' };
  send.mockResolvedValue({ cookies: [host, shared] });
  expect(await context.getCookies(new URL('https://example.test/shopping'))).toHaveLength(0);
  expect(await context.getCookies(new URL('https://sub.example.test/shop/item'))).toHaveLength(1);
  expect(await context.getCookies(new URL('https://example.test/shop'))).toHaveLength(2);
});

test('preserve scope, partition and expiration in the browser cookie representation', async () => {
  const { context, send } = scope();
  const partitionKey = { topLevelSite: 'https://app.test', hasCrossSiteAncestor: true };
  const cookie = {
    domain: '.example.test',
    name: '',
    value: 'blue',
    path: '/',
    partitionKey,
    expires: 1800000000,
  };
  send.mockResolvedValue({ cookies: [cookie] });
  const [item] = await context.getCookies();
  expect(item.sameSite).toBeUndefined();
  expect(item.partitionKey).toEqual(partitionKey);
  await context.addCookies(
    [{ ...item, sameSite: 'None', expires: 1800000000000 }],
    ['https://badexample.test', 'https://example.test/'],
  );
  expect(send.mock.calls[1][1].cookies[0]).toMatchObject({
    ...cookie,
    secure: true,
    sameSite: 'None',
    url: 'https://example.test/',
  });
  await expect(context.addCookies([{ ...item, partitionKeyOpaque: true }])).rejects.toThrow(
    /opaque/,
  );
});

test('honor Max-Age across ports and identify the removed path', () => {
  const records = new Resources({ logger: { createChild: () => ({}) } } as any);
  const seen: any[] = [];
  records.on('cookie-change', e => seen.push(e));
  function record(value: string, port = 80) {
    (records as any).recordCookies(1, {
      url: new URL('http://shop.test:' + port + '/items/list'),
      response: { headers: { 'set-cookie': value } },
    });
  }
  record('theme=none; Max-Age=0');
  record('theme=dark; Path=/');
  record('theme=blue');
  record('theme=unused; Max-Age=0; Expires=Wed, 21 Oct 2037 07:28:00 GMT', 8080);
  expect(seen.map(x => x.action)).toEqual(['add', 'add', 'remove']);
  expect(seen[2].cookie).toMatchObject({
    domain: 'shop.test',
    path: '/items',
    name: 'theme',
    value: 'blue',
  });
  records.cleanup();
});
