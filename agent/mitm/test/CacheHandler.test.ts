import MitmRequestContext from '../lib/MitmRequestContext';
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

test('never stores partial responses or proposes a full response for a range', () => {
  const url = 'https://site.test/partial';
  const cache = new HttpResponseCache(2);
  const ctx = createContext(url);
  ctx.status = 206;
  ctx.responseHeaders = { ETag: '"range"', 'Content-Range': 'bytes 0-2/99' };
  const handler = new CacheHandler(cache, ctx);
  handler.onResponseData(Buffer.from('abc'));
  handler.onResponseEnd();
  expect(cache.get(url)).toBeNull();
  cache.add(url, Buffer.from('complete'), { ETag: '"all"' });
  ctx.requestHeaders.Range = 'bytes=0-2';
  handler.onRequest();
  expect(handler.didProposeCachedResource).toBe(false);
});

test.each([
  { Vary: 'Accept-Language' },
  { Vary: '*' },
  { 'Cache-Control': ['public', 'max-age=0, No-Store'] },
  { 'Cache-Control': 'PRIVATE' },
])('discard superseded variants %o', headers => {
  const cache = new HttpResponseCache();
  const url = 'https://site.test/vary';
  cache.add(url, Buffer.from('old'), { ETag: 'old' });
  cache.add(url, Buffer.from('new'), { ETag: 'new', ...headers } as any);
  expect(cache.get(url)).toBeNull();
});

test('respect client modification dates and fresh pushes', () => {
  const cache = new HttpResponseCache();
  const ctx = createContext('https://site.test/object');
  cache.add(ctx.url.href, Buffer.from('old'), { ETag: 'old' });
  const handler = new CacheHandler(cache, ctx);
  ctx.requestHeaders['If-Modified-Since'] = 'Thu, 01 Jan 1970 00:00:00 GMT';
  handler.onRequest();
  expect(handler.didProposeCachedResource).toBe(false);
  handler.onHttp2PushStream();
  expect(handler.shouldServeCachedData).toBe(false);
});

test('a changed representation refreshes the proposed entry', () => {
  const cache = new HttpResponseCache();
  const ctx = createContext('https://site.test/changed');
  cache.add(ctx.url.href, Buffer.from('old'), { ETag: 'old' });
  const handler = new CacheHandler(cache, ctx);
  handler.onRequest();
  ctx.status = 200;
  ctx.responseHeaders = { ETag: 'new' };
  handler.onResponseHeaders();
  handler.onResponseData(Buffer.from('new content'));
  handler.onResponseEnd();
  expect(cache.get(ctx.url.href)?.file.toString()).toBe('new content');
});

test('record the reconstructed response under the receiving session limit', () => {
  const cache = new HttpResponseCache();
  const ctx = createContext('https://site.test/object');
  cache.add(ctx.url.href, Buffer.from('long body'), {
    ETag: 'old',
    'Content-Disposition': 'attachment',
  });
  ctx.requestSession = { maxRecordedBodyBytes: 2 } as any;
  const handler = (ctx.cacheHandler = new CacheHandler(cache, ctx));
  handler.onRequest();
  ctx.originalStatus = ctx.status = 304;
  handler.onResponseHeaders();
  expect(ctx.responseHeaders?.['Content-Disposition']).toBe('attachment');
  expect(handler.onResponseData(handler.cacheData!).length).toBe(9);
  expect(handler.bodyTooLargeToRecord).toBe(true);
  expect(handler.buffer).toBeNull();
  const event = MitmRequestContext.toEmittedResource(ctx);
  expect(event.response?.statusCode).toBe(200);
});

test('a validator forbidding storage invalidates future reuse', () => {
  const cache = new HttpResponseCache();
  const ctx = createContext('https://site.test/object');
  cache.add(ctx.url.href, Buffer.from('cached'), { ETag: 'old' });
  const handler = new CacheHandler(cache, ctx);
  handler.onRequest();
  ctx.status = 304;
  ctx.responseHeaders = { 'Cache-Control': 'No-Store' };
  handler.onResponseHeaders();
  expect(cache.get(ctx.url.href)).toBeNull();
});
