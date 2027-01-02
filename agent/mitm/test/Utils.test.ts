import MitmRequestContext from '../lib/MitmRequestContext';
import * as v8 from 'v8';
import * as vm from 'vm';
import RequestSession from '../handlers/RequestSession';
import HeadersHandler from '../handlers/HeadersHandler';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import { parseRawHeaders, toLowerCase } from '../lib/Utils';

function collectGarbage(): void {
  if (!global.gc) v8.setFlagsFromString('--expose-gc');
  const gc = (global.gc ?? vm.runInNewContext('gc')) as () => void;
  gc();
  gc();
}

test('lower-cases header names, including names like Object.prototype keys', () => {
  expect(toLowerCase('Content-Type')).toBe('content-type');
  expect(toLowerCase('x-already-lower')).toBe('x-already-lower');
  expect(toLowerCase('Constructor')).toBe('constructor');
  expect(toLowerCase('__proto__')).toBe('__proto__');

  const headers = parseRawHeaders(['__proto__', 'a', 'Constructor', 'b', 'Set-Cookie', 'c']);
  expect(headers.__proto__).toBe('a');
  expect(headers.Constructor).toBe('b');
  expect(headers['Set-Cookie']).toEqual(['c']);
});

test('keeps no memory for the response header names it has read', () => {
  const ctx = {} as IMitmRequestContext;
  const readResponseHeaders = (count: number, offset: number): void => {
    const name = Buffer.alloc(8 * 1024, 'X');
    for (let i = 0; i < count; i += 1) {
      // a new, long name each time, as a website can send
      name.write(`Y${offset + i}-`, 0, 'latin1');
      HeadersHandler.cleanResponseHeaders(ctx, parseRawHeaders([name.toString('latin1'), '1']));
    }
  };
  readResponseHeaders(10, 0);
  collectGarbage();
  const before = process.memoryUsage().heapUsed;

  readResponseHeaders(9e3, 10);
  collectGarbage();
  const retainedMb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
  // the names alone are over 70 MB
  expect(retainedMb).toBeLessThan(16);
});

test('combine mixed-case duplicates under the first spelling', () => {
  const headers = parseRawHeaders([
    'X-Example',
    'one',
    'x-example',
    'two',
    'Set-Cookie',
    'a',
    'set-cookie',
    'b',
  ]);
  expect(headers['X-Example']).toEqual(['one', 'two']);
  expect(headers['Set-Cookie']).toEqual(['a', 'b']);
});

test('preserve authority and an empty query in HTTP/2 conversion', () => {
  const ctx = {
    url: new URL('https://host.test/path?#frag'),
    method: 'GET',
    requestHeaders: { Host: 'virtual.test:8443' },
  } as any;
  HeadersHandler.prepareRequestHeadersForHttp2(ctx);
  expect(ctx.requestHeaders[':authority']).toBe('virtual.test:8443');
  expect(ctx.requestHeaders[':path']).toBe('/path?');
});

test('preserve a malformed Location and interpret UTF-8 bytes', () => {
  const ctx = {
    url: new URL('https://site.test/'),
    status: 302,
    responseHeaders: { Location: 'http://[' },
  } as any;
  expect(HeadersHandler.checkForRedirectResponseLocation(ctx)).toBeUndefined();
  expect(ctx.responseHeaders.Location).toBe('http://[');
  ctx.responseHeaders.Location = Buffer.from('/café').toString('latin1');
  expect(HeadersHandler.checkForRedirectResponseLocation(ctx)?.pathname).toBe('/caf%C3%A9');
});

test('choose the latest preceding redirect without the fragment or a future match', () => {
  const session = Object.create(RequestSession.prototype);
  session.redirectsByRedirectedUrl = {};
  for (const time of [10, 20, 40]) {
    session.trackResourceRedirects({
      url: new URL('https://origin.test/' + time),
      requestTime: time - 1,
      responseTime: time,
      redirectedToUrl: 'https://final.test/#target',
    });
  }
  const request = { url: new URL('https://final.test'), requestTime: 30 } as any;
  session.lookupSourceRedirect(request);
  expect(request.previousUrl).toBe('https://origin.test/20');
});

test('a rejected navigation notification is reported and later providers still run', async () => {
  const session = Object.create(RequestSession.prototype);
  const next = vi.fn();
  const error = new Error('notification');
  session.hooks = [
    {
      websiteHasFirstPartyInteraction: async () => {
        throw error;
      },
    },
    { websiteHasFirstPartyInteraction: next },
  ];
  session.logger = { warn: vi.fn() };
  await session.recordDocumentUserActivity({ url: 'https://example.org/' });
  expect(session.logger.warn).toHaveBeenCalledWith('DocumentUserActivity.failed', { error });
  expect(next).toHaveBeenCalledTimes(1);
});

test.each([
  ['https://sub.example.co.uk', 'https://www.example.co.uk', 'same-site'],
  ['https://other.co.uk', 'https://www.example.co.uk', 'cross-site'],
  ['https://example.org.attacker.test', 'https://example.org', 'cross-site'],
  ['https://example.org', 'wss://example.org', 'same-origin'],
  ['https://example.org', 'http://example.org', 'cross-site'],
  ['https://example.org', 'https://example.org:8080', 'same-site'],
  ['null', 'https://example.org', 'cross-site'],
])('classify %s against %s', (origin, target, expected) => {
  expect(MitmRequestContext.getOriginType(new URL(target), { origin })).toBe(expected);
});
test.each([
  ['Image', '/favicon.ico?cache=1', true],
  ['Other', '/assets/image.ICO', true],
  ['Image', '/image.png?dir=favicon.ico', false],
  ['Document', '/favicon.ico', false],
])(
  'icon interceptor agrees at request and response for %s %s',
  async (resourceType, path, expected) => {
    const session = Object.create(RequestSession.prototype);
    session.hooks = [];
    session.interceptorHandlers = [{ types: ['Ico'], handlerFn: () => true }];
    const url = new URL(String(path), 'https://example.org');
    expect(await session.willInterceptRequest(url, resourceType)).toBe(expected);
    expect(await session.didHandleInterceptResponse({ url, resourceType }, {}, {})).toBe(expected);
  },
);
