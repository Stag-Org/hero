import CacheHandler from '../handlers/CacheHandler';
import HttpResponseCache from '../lib/HttpResponseCache';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';

const enabled = CacheHandler.isEnabled;
beforeAll(() => {
  CacheHandler.isEnabled = true;
});
afterAll(() => {
  CacheHandler.isEnabled = enabled;
});

function createContext(url: string): IMitmRequestContext {
  return {
    method: 'GET',
    url: new URL(url),
    requestHeaders: {},
    responseHeaders: {},
    isServerHttp2: false,
    setState: () => null,
  } as unknown as IMitmRequestContext;
}

test('answers a 304 with the cached body even if the entry was evicted meanwhile (#197)', () => {
  const url = 'https://site.test/cached.js';
  const cache = new HttpResponseCache(1);
  cache.add(url, Buffer.from('cached body'), { ETag: '"v1"', 'Content-Type': 'text/javascript' });

  const ctx = createContext(url);
  const handler = new CacheHandler(cache, ctx);
  handler.onRequest();
  expect(ctx.requestHeaders['If-None-Match']).toBe('"v1"');

  // another request fills the one-entry cache and evicts ours before the 304 arrives
  cache.add('https://site.test/other.js', Buffer.from('other'), { ETag: '"o1"' });
  expect(cache.get(url)).toBeNull();

  ctx.status = 304;
  ctx.responseHeaders = { ETag: '"v1"' };
  handler.onResponseHeaders();
  expect(ctx.status).toBe(200);
  expect(handler.cacheData?.toString()).toBe('cached body');
  expect(ctx.responseHeaders['Content-Length']).toBe(String('cached body'.length));
});
