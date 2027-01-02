import * as http from 'http';
import * as http2 from 'http2';
import * as net from 'net';
import * as zlib from 'zlib';
import { AddressInfo } from 'net';
import { createProxy } from 'proxy';
import { Helpers } from '@stag-org/hero-testing';
import ConnectionToHeroClient from '../connections/ConnectionToHeroClient';
import Core, { Session } from '../index';
import {
  getAcceptLanguage,
  getFetchSite,
  getReferer,
  getSameSiteContext,
} from '../lib/DirectRequests';

let connection: ConnectionToHeroClient;
beforeAll(() => {
  const core = new Core();
  connection = core.addConnection();
  Helpers.onClose(() => connection.disconnect(), true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

interface ISeenRequest {
  url: string;
  method: string;
  rawHeaders: string[];
  body?: string;
}

async function createSession(options: any = {}): Promise<{ session: Session; tab: any }> {
  const meta = await connection.createSession({ locale: 'de-DE,fr', ...options });
  const session = Session.get(meta.sessionId);
  Helpers.needsClosing.push(session!);
  return { session: session!, tab: Session.getTab(meta)! };
}

/** Header names and values in order, without the ones that legitimately differ between two requests. */
function comparable(raw: string[], skip: string[] = []): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < raw.length; i += 2) {
    if (skip.includes(raw[i].toLowerCase())) continue;
    pairs.push([raw[i], raw[i + 1]]);
  }
  return pairs;
}

/** Every cookie sent, from one header or several (HTTP/2 sends each cookie as its own field). */
function cookiesOf(request: ISeenRequest | undefined): string[] {
  if (!request) throw new Error('The request was not seen.');
  return comparable(request.rawHeaders)
    .filter(x => x[0].toLowerCase() === 'cookie')
    .flatMap(x => x[1].split('; '))
    .filter(Boolean);
}

function recordingHandler(
  seen: ISeenRequest[],
  respond?: (req: http.IncomingMessage | http2.Http2ServerRequest, res: any) => void,
) {
  return (req: http.IncomingMessage | http2.Http2ServerRequest, res: any): void => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      seen.push({
        url: req.url!,
        method: req.method!,
        rawHeaders: req.rawHeaders,
        body: Buffer.concat(chunks).toString(),
      });
      if (respond) return respond(req, res);
      res.setHeader('content-type', 'text/html');
      res.setHeader('access-control-allow-origin', '*');
      res.end('<html><body>ok</body></html>');
    });
  };
}

describe('headers', () => {
  test('preserves explicit document negotiation and range encoding', async () => {
    const seen: ISeenRequest[] = [];
    const server = await Helpers.runHttp2Server(recordingHandler(seen));
    const { session } = await createSession();
    await session.request(`${server.url}document`, {
      headers: { aCCept: 'application/pdf', Range: 'bytes=0-63', 'Accept-Encoding': 'identity' },
    });
    const headers = Object.fromEntries(comparable(seen[0].rawHeaders));
    expect(headers.accept).toBe('application/pdf');
    expect(headers['accept-encoding']).toBe('identity');
    expect(headers.range).toBe('bytes=0-63');
  });
  test('a navigation sends the same headers in the same order as the browser (HTTP/2)', async () => {
    const seen: ISeenRequest[] = [];
    const server = await Helpers.runHttp2Server(recordingHandler(seen));
    const { session, tab } = await createSession();

    await tab.goto(`${server.url}page`);
    await tab.waitForLoad('DomContentLoaded');
    const browser = seen.find(x => x.url === '/page');

    const response = await session.request(`${server.url}page`);
    expect(response.status).toBe(200);
    expect(response.protocol).toBe('h2');
    expect(response.body.toString()).toContain('ok');
    const direct = seen.filter(x => x.url === '/page')[1];

    expect(comparable(direct.rawHeaders)).toEqual(comparable(browser!.rawHeaders));
    expect(comparable(direct.rawHeaders).map(x => x[0])).toContain('priority');
  });

  test('a navigation sends the same headers in the same order as the browser (HTTP/1.1)', async () => {
    const seen: ISeenRequest[] = [];
    const server = await Helpers.runHttpsServer(recordingHandler(seen));
    const { session, tab } = await createSession();

    await tab.goto(`${server.baseUrl}/page`);
    await tab.waitForLoad('DomContentLoaded');
    const browser = seen.find(x => x.url === '/page');

    const response = await session.request(`${server.baseUrl}/page`);
    expect(response.protocol).toBe('http/1.1');
    const direct = seen.filter(x => x.url === '/page')[1];
    expect(comparable(direct.rawHeaders)).toEqual(comparable(browser!.rawHeaders));
  });

  test('a fetch sends the same headers as fetch() in the page', async () => {
    const seen: ISeenRequest[] = [];
    const server = await Helpers.runHttp2Server(recordingHandler(seen));
    const crossSite = await Helpers.runHttpsServer(recordingHandler(seen));
    const { session, tab } = await createSession();

    await tab.goto(`${server.url}page`);
    await tab.waitForLoad('DomContentLoaded');
    const frame = tab.mainFrameEnvironment.frame;
    await frame.evaluate(`fetch('${server.url}api?a=1').then(r => r.text())`);
    await frame.evaluate(`fetch('${crossSite.baseUrl}/api?b=1').then(r => r.text())`);
    await frame.evaluate(
      `fetch('${server.url}post', { method: 'POST', body: JSON.stringify({ x: 1 }), headers: { 'content-type': 'application/json' } }).then(r => r.text())`,
    );

    await session.request(`${server.url}api?a=1`, { mode: 'fetch', referrer: `${server.url}page` });
    await session.request(`${crossSite.baseUrl}/api?b=1`, {
      mode: 'fetch',
      referrer: `${server.url}page`,
    });
    await session.request(`${server.url}post`, {
      mode: 'fetch',
      method: 'POST',
      referrer: `${server.url}page`,
      body: JSON.stringify({ x: 1 }),
      headers: { 'content-type': 'application/json' },
    });

    for (const path of ['/api?a=1', '/api?b=1', '/post']) {
      const [browser, direct] = seen.filter(x => x.url === path);
      expect(direct).toBeTruthy();
      expect(comparable(direct.rawHeaders)).toEqual(comparable(browser.rawHeaders));
      expect(direct.body).toBe(browser.body);
    }
  });

  test('a browserless session sends the same headers as a browser session', async () => {
    const seen: ISeenRequest[] = [];
    const server = await Helpers.runHttp2Server(recordingHandler(seen));
    const { session, tab } = await createSession();
    await tab.goto(`${server.url}page`);
    await tab.waitForLoad('DomContentLoaded');

    const { session: browserless } = await createSession({
      mode: 'browserless',
      userAgent: session.emulationProfile.userAgentOption!.string,
    });
    expect(browserless.browserContext).toBeFalsy();
    await browserless.request(`${server.url}page`);

    const [browser, direct] = seen.filter(x => x.url === '/page');
    expect(comparable(direct.rawHeaders)).toEqual(comparable(browser.rawHeaders));
  });
});

describe('cookies', () => {
  test('flow both ways between the browser and requests', async () => {
    const seen: ISeenRequest[] = [];
    const server = await Helpers.runHttp2Server(
      recordingHandler(seen, (req, res) => {
        if (req.url === '/set-by-page') {
          res.setHeader('set-cookie', ['page=1; Path=/', 'lax=2; SameSite=Lax']);
        }
        if (req.url === '/set-by-request') {
          res.setHeader('set-cookie', 'fromRequest=3; Path=/; HttpOnly');
        }
        res.setHeader('content-type', 'text/html');
        res.end('<html><body>ok</body></html>');
      }),
    );
    const { session, tab } = await createSession();
    await tab.goto(`${server.url}set-by-page`);
    await tab.waitForLoad('DomContentLoaded');
    await tab.mainFrameEnvironment.frame.evaluate(`document.cookie = 'script=4'`);

    await session.request(`${server.url}set-by-request`);
    const sent = seen.find(x => x.url === '/set-by-request');
    expect(cookiesOf(sent).sort()).toEqual(['lax=2', 'page=1', 'script=4']);

    await tab.goto(`${server.url}after`);
    await tab.waitForLoad('DomContentLoaded');
    const browser = seen.find(x => x.url === '/after');
    expect(cookiesOf(browser)).toContain('fromRequest=3');

    // and the same cookie fields, in the same order, as the browser
    await session.request(`${server.url}after`);
    const direct = seen.filter(x => x.url === '/after')[1];
    expect(comparable(direct.rawHeaders)).toEqual(comparable(browser!.rawHeaders));
  });

  test('a browserless session keeps its own cookies and honours SameSite', async () => {
    const seen: ISeenRequest[] = [];
    const server = await Helpers.runHttpsServer(
      recordingHandler(seen, (req, res) => {
        if (req.url === '/login') {
          res.setHeader('set-cookie', [
            'plain=1; Path=/',
            'strict=2; SameSite=Strict; Secure',
            'none=3; SameSite=None; Secure',
            'gone=4; Max-Age=0',
          ]);
        }
        res.end('ok');
      }),
    );
    const { session } = await createSession({ mode: 'browserless' });
    await session.request(`${server.baseUrl}/login`);

    await session.request(`${server.baseUrl}/same-site`);
    // a cross-site fetch only gets SameSite=None cookies
    await session.request(`${server.baseUrl}/cross-site`, {
      mode: 'fetch',
      referrer: 'https://www.example.org/',
    });
    // a cross-site navigation also gets Lax (and unspecified) cookies
    await session.request(`${server.baseUrl}/cross-site-nav`, {
      referrer: 'https://www.example.org/',
    });

    const cookieFor = (url: string): string[] => cookiesOf(seen.find(x => x.url === url)).sort();
    expect(cookieFor('/same-site')).toEqual(['none=3', 'plain=1', 'strict=2']);
    expect(cookieFor('/cross-site')).toEqual(['none=3']);
    expect(cookieFor('/cross-site-nav')).toEqual(['none=3', 'plain=1']);
  });
});

test('follows redirects like Chrome and decodes the body', async () => {
  const seen: ISeenRequest[] = [];
  const server = await Helpers.runHttpsServer(
    recordingHandler(seen, (req, res) => {
      if (req.url === '/form') {
        res.statusCode = 303;
        res.setHeader('location', '/result');
        return res.end();
      }
      if (req.url === '/moved') {
        res.statusCode = 301;
        res.setHeader('location', '/gzipped');
        return res.end();
      }
      if (req.url === '/gzipped') {
        res.setHeader('content-encoding', 'gzip');
        return res.end(zlib.gzipSync('gzipped body'));
      }
      if (req.url === '/result') {
        res.setHeader('content-encoding', 'br');
        return res.end(zlib.brotliCompressSync('{"done":true}'));
      }
      res.end('ok');
    }),
  );
  const { session } = await createSession({ mode: 'browserless' });

  const moved = await session.request(`${server.baseUrl}/moved`);
  expect(moved.url).toBe(`${server.baseUrl}/gzipped`);
  expect(moved.redirectChain).toEqual([`${server.baseUrl}/moved`]);
  expect(moved.body.toString()).toBe('gzipped body');

  const posted = await session.request(`${server.baseUrl}/form`, {
    method: 'POST',
    body: 'a=1',
    referrer: `${server.baseUrl}/`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  expect(JSON.parse(posted.body.toString())).toEqual({ done: true });
  const result = seen.find(x => x.url === '/result');
  expect(result!.method).toBe('GET');
  expect(result!.rawHeaders.map(x => x.toLowerCase())).not.toContain('content-type');
  expect(seen.find(x => x.url === '/form')!.body).toBe('a=1');

  const manual = await session.request(`${server.baseUrl}/moved`, { redirect: 'manual' });
  expect(manual.status).toBe(301);
  expect(manual.headers.location).toBe('/gzipped');
});

test('drops credentials on a redirect to another origin, like fetch', async () => {
  const seen: ISeenRequest[] = [];
  const other = await Helpers.runHttpsServer(recordingHandler(seen));
  const server = await Helpers.runHttpsServer(
    recordingHandler(seen, (req, res) => {
      if (req.url === '/same-origin') {
        res.statusCode = 302;
        res.setHeader('location', '/landing');
        return res.end();
      }
      if (req.url === '/other-origin') {
        res.statusCode = 302;
        res.setHeader('location', `${other.baseUrl}/other-landing`);
        return res.end();
      }
      res.end('ok');
    }),
  );
  const { session } = await createSession({ mode: 'browserless' });
  const headers = { Authorization: 'Bearer secret' };
  await session.request(`${server.baseUrl}/same-origin`, { headers });
  await session.request(`${server.baseUrl}/other-origin`, { headers });

  const headerNames = (url: string): string[] =>
    comparable(seen.find(x => x.url === url)!.rawHeaders).map(x => x[0].toLowerCase());
  for (const url of ['/same-origin', '/landing', '/other-origin']) {
    expect(headerNames(url)).toContain('authorization');
  }
  expect(headerNames('/other-landing')).not.toContain('authorization');
});

test('only follows redirects to http and https urls', async () => {
  const server = await Helpers.runHttpsServer((req, res) => {
    res.statusCode = 302;
    res.setHeader('location', 'file:///etc/hosts');
    res.end();
  });
  const { session } = await createSession({ mode: 'browserless' });
  await expect(session.request(`${server.baseUrl}/`, { timeoutMs: 5e3 })).rejects.toThrow(
    'only supports http and https urls (file:)',
  );
});

test('refuses a body that decodes to more than the limit', async () => {
  // 101 gzip members of 1 MiB of zeros: about 100 KB, decoding to 101 MiB
  const member = zlib.gzipSync(Buffer.alloc(1024 * 1024));
  const body = Buffer.concat(new Array(101).fill(member));
  const server = await Helpers.runHttpsServer((req, res) => {
    res.setHeader('content-encoding', 'gzip');
    res.end(body);
  });
  const { session } = await createSession({ mode: 'browserless' });
  await expect(session.request(`${server.baseUrl}/`)).rejects.toThrow('decodes to more than');
});

test('records each request as a session resource', async () => {
  const server = await Helpers.runHttpsServer((req, res) => {
    if (req.url === '/start') {
      res.statusCode = 302;
      res.setHeader('location', '/end');
      return res.end();
    }
    res.end('final');
  });
  const { session } = await createSession({ mode: 'browserless' });
  const response = await session.request(`${server.baseUrl}/start`);
  session.db.flush();
  const resources = session.db.resources.all();
  const urls = resources.map(x => x.requestUrl);
  expect(urls).toEqual([`${server.baseUrl}/start`, `${server.baseUrl}/end`]);
  const final = resources.find(x => x.id === response.id);
  expect(final!.statusCode).toBe(200);
  expect(final!.type).toBe('Document');
  expect(Buffer.from(final!.responseData!).toString()).toBe('final');
});

test('sends the same TLS ClientHello as the browser', async () => {
  const hellos: Buffer[] = [];
  const tlsServer = net.createServer(socket => {
    socket.once('data', data => {
      hellos.push(data);
      socket.destroy();
    });
  });
  await new Promise<void>(resolve => tlsServer.listen(0, resolve));
  Helpers.onClose(() => new Promise(resolve => tlsServer.close(resolve)));
  const url = `https://localhost:${(tlsServer.address() as AddressInfo).port}/`;

  const { tab } = await createSession();
  await tab.goto(url).catch(() => null);
  const browserHello = hellos[0];
  expect(browserHello).toBeTruthy();

  const { session } = await createSession({ mode: 'browserless' });
  await expect(session.request(url, { timeoutMs: 5e3 })).rejects.toThrow();
  const directHello = hellos[hellos.length - 1];
  expect(directHello).not.toBe(browserHello);

  expect(summarizeClientHello(directHello)).toEqual(summarizeClientHello(browserHello));
});

test('uses the session upstream proxy', async () => {
  const server = await Helpers.runHttpsServer((req, res) => res.end('through the proxy'));
  const proxyServer = http.createServer();
  const proxy = createProxy(proxyServer);
  proxy.authenticate = Helpers.isLocalProxyRequest;
  let connects = 0;
  proxy.on('connect', () => (connects += 1));
  await new Promise<void>(resolve => proxy.listen(0, resolve));
  proxy.unref();
  Helpers.onClose(() => new Promise(resolve => proxyServer.close(resolve)));
  const upstreamProxyUrl = `http://localhost:${(proxy.address() as AddressInfo).port}`;

  const { session } = await createSession({ mode: 'browserless', upstreamProxyUrl });
  const response = await session.request(`${server.baseUrl}/`);
  expect(response.body.toString()).toBe('through the proxy');
  expect(connects).toBeGreaterThanOrEqual(1);
});

test('request helpers follow Chrome', () => {
  expect(getAcceptLanguage('en-US')).toBe('en-US');
  expect(getAcceptLanguage('de-DE,de,en-US,en')).toBe('de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7');

  const page = new URL('https://www.example.com/a/b?c=1#hash');
  expect(getReferer(page, new URL('https://www.example.com/x'))).toBe(
    'https://www.example.com/a/b?c=1',
  );
  expect(getReferer(page, new URL('https://api.example.com/x'))).toBe('https://www.example.com/');
  expect(getReferer(page, new URL('http://www.example.com/x'))).toBeUndefined();

  const chain = (...urls: string[]): URL[] => urls.map(x => new URL(x));
  expect(getFetchSite('navigate', null, chain('https://a.com/', 'https://b.com/'))).toBe('none');
  expect(getFetchSite('fetch', 'https://www.a.com', chain('https://api.a.com/'))).toBe('same-site');
  expect(
    getFetchSite('fetch', 'https://www.a.com', chain('https://b.com/', 'https://www.a.com/')),
  ).toBe('cross-site');
  expect(getSameSiteContext('navigate', 'GET', 'https://b.com', chain('https://a.com/'))).toBe(
    'lax',
  );
  expect(getSameSiteContext('navigate', 'POST', 'https://b.com', chain('https://a.com/'))).toBe(
    'none',
  );
  expect(getSameSiteContext('fetch', 'GET', 'https://x.a.com', chain('https://a.com/'))).toBe(
    'strict',
  );
});

/** Cipher suites and extension types of a TLS ClientHello, without GREASE values. */
function summarizeClientHello(record: Buffer): { ciphers: number[]; extensions: number[] } {
  const isGrease = (value: number): boolean => (value & 0x0f0f) === 0x0a0a;
  let offset = 5 + 4; // record header + handshake header
  offset += 2 + 32; // client version + random
  offset += 1 + record[offset]; // session id
  const cipherLength = record.readUInt16BE(offset);
  offset += 2;
  const ciphers: number[] = [];
  for (let i = 0; i < cipherLength; i += 2) {
    const cipher = record.readUInt16BE(offset + i);
    if (!isGrease(cipher)) ciphers.push(cipher);
  }
  offset += cipherLength;
  offset += 1 + record[offset]; // compression methods
  const extensionsEnd = offset + 2 + record.readUInt16BE(offset);
  offset += 2;
  const extensions: number[] = [];
  while (offset + 4 <= extensionsEnd && offset + 4 <= record.length) {
    const type = record.readUInt16BE(offset);
    const length = record.readUInt16BE(offset + 2);
    if (!isGrease(type)) extensions.push(type);
    offset += 4 + length;
  }
  // Chrome shuffles extension order on every connection
  return { ciphers, extensions: extensions.sort((a, b) => a - b) };
}

test.each(['POST', 'DELETE'])(
  'direct %s delivers full bodies under a small recording limit',
  async method => {
    let received = '';
    const server = await Helpers.runHttp2Server((req, res) => {
      req.on('data', chunk => {
        received += chunk.toString();
      });
      req.on('end', () => res.end('complete reply'));
    });
    const { session } = await createSession({ mode: 'browserless' });
    session.mitmRequestSession.maxRecordedBodyBytes = 3;
    const result = await session.request(server.baseUrl + '/', { method, body: 'complete upload' });
    expect(received).toBe('complete upload');
    expect(result.body.toString()).toBe('complete reply');
    session.db.flush();
    const row = session.db.resources.all().find(x => x.id === result.id)!;
    expect(row.responseBodyTooLargeToRecord).toBe(1);
    expect(row.requestPostDataTooLargeToRecord).toBe(1);
    expect(row.responseData).toBeFalsy();
    expect(row.requestPostData).toBeFalsy();
  },
);

test('a delayed hook cannot dispatch a timed out direct request', async () => {
  const received = vi.fn();
  const server = await Helpers.runHttpsServer((_req, res) => {
    received();
    res.end('late');
  });
  const { session } = await createSession({ mode: 'browserless' });
  let release!: () => void;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const beforeHttpRequest = vi.fn(async () => {
    await gate;
  });
  session.mitmRequestSession.hook({ beforeHttpRequest });
  try {
    await expect(session.request(server.baseUrl + '/', { timeoutMs: 1000 })).rejects.toThrow(
      /timeout/i,
    );
    expect(beforeHttpRequest).toHaveBeenCalled();
  } finally {
    release();
  }
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(received).not.toHaveBeenCalled();
});
