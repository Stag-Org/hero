import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import * as http2 from 'http2';
import { text } from 'node:stream/consumers';
import { IncomingHttpHeaders, IncomingHttpStatusHeader } from 'http2';
import { URL } from 'url';
import * as Fs from 'fs';
import * as net from 'net';
import * as tls from 'tls';
import { Duplex } from 'stream';
import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import MitmSocketSession from '@stag-org/unblocked-agent-mitm-socket/lib/MitmSocketSession';
import CertificateGenerator from '@stag-org/unblocked-agent-mitm-socket/lib/CertificateGenerator';
import MitmServer from '../lib/MitmProxy';
import RequestSession from '../handlers/RequestSession';
import HttpRequestHandler from '../handlers/HttpRequestHandler';
import HeadersHandler from '../handlers/HeadersHandler';
import MitmRequestContext from '../lib/MitmRequestContext';
import MitmRequestAgent from '../lib/MitmRequestAgent';
import { parseRawHeaders } from '../lib/Utils';
import CacheHandler from '../handlers/CacheHandler';
import env from '../env';
import { MitmProxy } from '../index';
import { createPromise } from '@stag-org/commons/lib/utils';

const mocks = {
  httpRequestHandler: {
    onRequest: vi.spyOn<any, any>(HttpRequestHandler.prototype, 'onRequest'),
  },
  MitmRequestContext: {
    create: vi.spyOn(MitmRequestContext, 'create'),
  },
  HeadersHandler: {
    determineResourceType: vi.spyOn(HeadersHandler, 'determineResourceType'),
  },
};

let certificateGenerator: CertificateGenerator;

beforeAll(() => {
  certificateGenerator = MitmProxy.createCertificateGenerator();
  Helpers.onClose(() => certificateGenerator.close(), true);
  mocks.HeadersHandler.determineResourceType.mockImplementation(async () => {
    return {
      resourceType: 'Document',
    } as any;
  });
});

beforeEach(() => {
  env.allowInsecure = true;
  mocks.httpRequestHandler.onRequest.mockClear();
  mocks.MitmRequestContext.create.mockClear();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test('should be able to handle an http2->http2 request', async () => {
  let headers: any;
  const server = await Helpers.runHttp2Server((req, res1) => {
    expect(
      req.rawHeaders
        .map((x, i) => {
          if (i % 2 === 0) return x;
          return undefined;
        })
        .filter(Boolean),
    ).toEqual(Object.keys(headers));
    return res1.end('h2 secure as anything!');
  });

  headers = {
    ':method': 'GET',
    ':authority': `${server.baseUrl.replace('https://', '')}`,
    ':scheme': 'https',
    ':path': '/temp1',
    'sec-ch-ua': '"Chromium";v="88", "Google Chrome";v="88", ";Not A Brand";v="99"',
    'sec-ch-ua-mobile': '?0',
    'upgrade-insecure-requests': 1,
    'user-agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/88.0.4324.150 Safari/537.36',
    accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.9',
    'sec-fetch-site': 'none',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-user': '?1',
    'sec-fetch-dest': 'document',
    'accept-encoding': 'gzip, deflate, br',
    'accept-language': 'en-US,en;q=0.9',
  };

  const client = await createH2Connection('h2-to-h2', server.baseUrl);

  const h2stream = client.request(headers, { weight: 216 });
  const buffer = await Helpers.readableToBuffer(h2stream);
  expect(buffer.toString()).toBe('h2 secure as anything!');

  expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(1);
  const call = mocks.MitmRequestContext.create.mock.calls[0];
  expect(call[0].isUpgrade).toBe(false);
  expect(call[0].clientToProxyRequest).toBeInstanceOf(http2.Http2ServerRequest);
});

test('should handle server closing connection', async () => {
  const server = await Helpers.runHttp2Server((req, res1) => {
    res1.end('h2 closing soon!');
    res1.stream.close(http2.constants.NGHTTP2_NO_ERROR);
  });

  const client = await createH2Connection('h2-close', server.baseUrl);

  const h2stream = client.request({
    ':path': '/',
  });
  const buffer = await Helpers.readableToBuffer(h2stream);
  expect(buffer.toString()).toBe('h2 closing soon!');
});

test('propagates an upstream reset after the first response bytes', async () => {
  const server = await Helpers.runHttp2Server((_req, res) => {
    res.writeHead(200);
    res.write('partial');
    setImmediate(() => res.stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR));
  });
  const client = await createH2Connection('h2-reset', server.baseUrl);
  const stream = client.request({ ':path': '/' });
  await expect(Helpers.readableToBuffer(stream)).rejects.toMatchObject({
    code: 'ERR_HTTP2_STREAM_ERROR',
  });
});

test('should send response header arrays through proxy', async () => {
  const server = await Helpers.runHttp2Server((req, res1) => {
    res1.setHeader('x-test', ['1', '2']);
    res1.end('headers done');
  });

  const client = await createH2Connection('h1-to-h2-response', server.baseUrl);

  const h2stream = client.request({
    ':path': '/',
  });
  const h2Headers = new Promise<string[]>(resolve => {
    // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
    h2stream.on('response', (headers: IncomingHttpHeaders, flags: number, rawHeaders: string[]) => {
      resolve(rawHeaders);
    });
  });
  const buffer = await Helpers.readableToBuffer(h2stream);
  expect(buffer.toString()).toBe('headers done');

  expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(1);
  const headers = parseRawHeaders(await h2Headers);
  expect(headers['x-test']).toHaveLength(2);
});

test('should support push streams', async () => {
  const server = await Helpers.runHttp2Server((req, res1) => {
    res1.createPushResponse(
      {
        ':path': '/push1',
      },
      (err, pushRes) => {
        pushRes.end('Push1');
      },
    );
    res1.createPushResponse(
      {
        ':path': '/push2',
        'send-1': ['a', 'b'],
      },
      (err, pushRes) => {
        pushRes.setHeader('x-push-test', ['1', '2', '3']);
        pushRes.end('Push2');
      },
    );
    res1.end('H2 response');
  });

  const client = await createH2Connection('push-streams', server.baseUrl);
  const pushedBodies: Record<string, Promise<Buffer>> = {};
  const pushRequestHeaders: {
    [path: string]: { requestHeaders: IHttpHeaders; responseHeaders?: IHttpHeaders };
  } = {};
  client.on(
    'stream',
    (
      stream: http2.ClientHttp2Stream,
      headers1: IncomingHttpHeaders,
      flags: number,
      rawHeaders: string[],
    ) => {
      const path = headers1[':path'] as string;
      pushedBodies[path] = Helpers.readableToBuffer(stream);
      pushRequestHeaders[path] = { requestHeaders: parseRawHeaders(rawHeaders) };
      stream.on(
        'push',
        (
          responseHeaders: IncomingHttpHeaders,
          responseFalgs: number,
          rawResponseHeaders: string[],
        ) => {
          pushRequestHeaders[path].responseHeaders = parseRawHeaders(rawResponseHeaders);
        },
      );
    },
  );
  const h2stream = client.request({ ':path': '/' });
  const buffer = await Helpers.readableToBuffer(h2stream);
  expect(buffer.toString()).toBe('H2 response');
  expect((await pushedBodies['/push1']).toString()).toBe('Push1');
  expect((await pushedBodies['/push2']).toString()).toBe('Push2');
  expect(pushRequestHeaders['/push1']).toBeTruthy();
  expect(pushRequestHeaders['/push2']).toBeTruthy();
  expect(pushRequestHeaders['/push2'].responseHeaders!['x-push-test']).toStrictEqual([
    '1',
    '2',
    '3',
  ]);
  expect(pushRequestHeaders['/push2'].requestHeaders['send-1']).toStrictEqual(['a', 'b']);
});

test('should handle cache headers for h2', async () => {
  const etags: string[] = [];
  CacheHandler.isEnabled = true;
  Helpers.onClose(() => (CacheHandler.isEnabled = false));
  const server = await Helpers.runHttp2Server((req, res) => {
    if (req.headers[':path'] === '/cached') {
      etags.push(req.headers['if-none-match'] as string);
      res.setHeader('etag', '"46e2aa1bef425becb0cb4651c23fff38:1573670083.753497"');
      return res.end('cached');
    }
    return res.end('bad data');
  });

  const client = await createH2Connection('cached-etag', server.baseUrl);
  const res1 = await client.request({ ':path': '/cached' });
  expect(res1).toBeTruthy();
  // CacheHandler commits the entry on response end, after headers are sent.
  // Starting the next request at the header event races the cache write.
  expect(await text(res1)).toBe('cached');
  expect(etags).toHaveLength(1);
  expect(etags[0]).not.toBeTruthy();

  const res2 = await client.request({ ':path': '/cached' });
  expect(res2).toBeTruthy();
  const result = await new Promise<IncomingHttpHeaders & IncomingHttpStatusHeader>(resolve =>
    res2.once('response', resolve),
  );
  expect(result[':status']).toBe(200);
  expect(await text(res2)).toBe('cached');
  expect(etags).toHaveLength(2);
  expect(etags[1]).toBe('"46e2aa1bef425becb0cb4651c23fff38:1573670083.753497"');

  const res3 = await client.request({ ':path': '/cached', 'if-none-match': 'etag2' });
  expect(res3).toBeTruthy();
  expect(await text(res3)).toBe('cached');
  expect(etags).toHaveLength(3);
  expect(etags[2]).toBe('etag2');
});

test('should send trailers', async () => {
  const server = await Helpers.runHttp2Server((req, res1) => {
    res1.writeHead(200, { header1: 'test' });
    res1.addTrailers({
      'mr-trailer': '1',
    });
    return res1.end('Trailin...');
  });

  const client = await createH2Connection('trailers', server.baseUrl);

  const h2stream = client.request({ ':path': '/' });
  const trailers = await new Promise<http2.IncomingHttpHeaders>(resolve =>
    h2stream.once('trailers', resolve),
  );
  const buffer = await Helpers.readableToBuffer(h2stream);
  expect(buffer.toString()).toBe('Trailin...');
  expect(trailers['mr-trailer']).toBe('1');
});

test('shares a connection with another host at the same IP only if its certificate covers that host', async () => {
  const sessionByAuthority: { [authority: string]: http2.Http2Session } = {};
  const server = http2.createSecureServer(
    {
      // valid for localhost and covered.test, not for not-covered.test
      key: Fs.readFileSync(`${__dirname}/../../testing/certs/multi-host-key.pem`),
      cert: Fs.readFileSync(`${__dirname}/../../testing/certs/multi-host-cert.pem`),
    },
    (req, res) => {
      sessionByAuthority[req.headers[':authority']!] = req.stream.session!;
      res.end('ok');
    },
  );
  const sessions = new Set<http2.ServerHttp2Session>();
  server.on('session', session => sessions.add(session));
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as net.AddressInfo).port;
  Helpers.onClose(() => {
    for (const session of sessions) session.destroy();
    return new Promise<void>(resolve => server.close(() => resolve()));
  });

  // every host resolves to this server
  const client = await createH2Connection('same-ip', `https://localhost:${port}`, session => {
    session.lookupDns = async () => '127.0.0.1';
  });
  const request = async (authority: string): Promise<number> => {
    const stream = client.request({ ':path': '/', ':authority': authority });
    const headers = await new Promise<http2.IncomingHttpHeaders>((resolve, reject) => {
      stream.once('response', resolve);
      stream.once('error', reject);
    });
    await Helpers.readableToBuffer(stream);
    return Number(headers[':status']);
  };

  await expect(request(`localhost:${port}`)).resolves.toBe(200);
  await expect(request(`covered.test:${port}`)).resolves.toBe(200);
  await expect(request(`not-covered.test:${port}`)).resolves.toBe(200);

  const first = sessionByAuthority[`localhost:${port}`];
  expect(first).toBeTruthy();
  expect(sessionByAuthority[`not-covered.test:${port}`]).toBeTruthy();
  expect({
    coveredSharesConnection: sessionByAuthority[`covered.test:${port}`] === first,
    notCoveredSharesConnection: sessionByAuthority[`not-covered.test:${port}`] === first,
  }).toEqual({ coveredSharesConnection: true, notCoveredSharesConnection: false });
});

test('does not share a connection with another host if the certificate names are unknown', async () => {
  const mitmServer = await MitmServer.start(certificateGenerator);
  Helpers.onClose(() => mitmServer.close());
  const fakeSocket = {
    serverName: 'a.test',
    isCertificateValidFor: () => undefined,
  } as unknown as MitmSocket;

  const canShare = (allowInsecureCertificates: boolean): boolean[] => {
    const session = createSession(mitmServer, 'unknown-names');
    session.allowInsecureCertificates = allowInsecureCertificates;
    const agent = new MitmRequestAgent(session);
    Helpers.onClose(() => agent.close());
    return ['a.test', 'b.test'].map(host => agent['canShareConnection'](fakeSocket, host));
  };

  // verifying certificates: only the host the connection was opened for
  expect(canShare(false)).toEqual([true, false]);
  // not verifying certificates: as before
  expect(canShare(true)).toEqual([true, true]);
});

test("should send Chrome's HTTP/2 stream priority to the origin", async () => {
  // An origin that logs the HEADERS frames it receives. Node's http2 module no longer reports
  // priority fields (DEP0194), so the frames are read before they reach it.
  const headersFrames: { path: string | null; streamId: number; flags: number; priority?: any }[] =
    [];
  const openingFrames: string[] = [];
  const origin = http2.createServer();
  const tlsServer = tls.createServer({ ...Helpers.sslCerts(), ALPNProtocols: ['h2'] }, socket => {
    const tap = new Duplex({
      read: () => socket.resume(),
      write: (chunk, encoding, callback) => socket.write(chunk, callback),
      final: callback => socket.end(callback),
      destroy: (error, callback) => {
        socket.destroy();
        callback(error);
      },
    });
    const preface = 24;
    let pending = Buffer.alloc(0);
    let skip = preface;
    socket.on('data', (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      if (skip && pending.length >= skip) {
        pending = pending.subarray(skip);
        skip = 0;
      }
      while (!skip && pending.length >= 9 && pending.length >= 9 + pending.readUIntBE(0, 3)) {
        const length = pending.readUIntBE(0, 3);
        const [type, flags] = [pending[3], pending[4]];
        const streamId = pending.readUInt32BE(5) & 0x7fffffff;
        const payload = pending.subarray(9, 9 + length);
        pending = pending.subarray(9 + length);
        openingFrames.push(`${type}:${flags & 1}`);
        if (type !== 1) continue;
        const frame: (typeof headersFrames)[0] = { path: null, streamId, flags };
        if (flags & 0x20) {
          const offset = flags & 0x8 ? 1 : 0;
          const dependency = payload.readUInt32BE(offset);
          frame.priority = {
            exclusive: dependency >= 0x80000000,
            dependency: dependency & 0x7fffffff,
            weight: payload[offset + 4] + 1,
          };
        }
        headersFrames.push(frame);
      }
      if (!tap.push(chunk)) socket.pause();
    });
    socket.on('end', () => tap.push(null));
    socket.on('close', () => tap.destroy());
    origin.emit('connection', tap);
  });
  await new Promise<void>(resolve => tlsServer.listen(0, resolve));
  Helpers.onClose(() => new Promise<void>(resolve => tlsServer.close(() => resolve())));
  Helpers.onClose(async () => origin.close());

  const imageArrived = createPromise();
  const documentArrived = createPromise();
  origin.on('stream', (stream, headers) => {
    headersFrames.find(x => x.streamId === stream.id)!.path = headers[':path'] as string;
    if (headers[':path'] === '/document') {
      documentArrived.resolve();
      // keep the document open while the image is requested, as a page load does
      void (async () => {
        await imageArrived.promise;
        stream.respond({ ':status': 200 });
        stream.end('doc');
      })();
    } else {
      imageArrived.resolve();
      stream.respond({ ':status': 200 });
      stream.end('img');
    }
  });

  const { port } = tlsServer.address() as net.AddressInfo;
  const client = await createH2Connection('h2-priority', `https://localhost:${port}`);
  const request = (path: string, priority: string): Promise<Buffer> => {
    const stream = client.request({
      ':method': 'GET',
      ':authority': `localhost:${port}`,
      ':scheme': 'https',
      ':path': path,
      priority,
    });
    return Helpers.readableToBuffer(stream);
  };
  const documentBody = request('/document', 'u=0, i');
  await documentArrived.promise;
  const imageBody = request('/image', 'u=2, i');
  expect((await Promise.all([documentBody, imageBody])).map(String)).toEqual(['doc', 'img']);

  const [document, image] = headersFrames;
  // Chrome 158: exclusive, weight from the urgency in the priority header, and a dependency on
  // the newest open stream that is at least as urgent
  expect({
    path: document.path,
    flags: document.flags & 0x20,
    priority: document.priority,
  }).toEqual({
    path: '/document',
    flags: 0x20,
    priority: { exclusive: true, dependency: 0, weight: 256 },
  });
  expect({ path: image.path, flags: image.flags & 0x20, priority: image.priority }).toEqual({
    path: '/image',
    flags: 0x20,
    priority: { exclusive: true, dependency: document.streamId, weight: 183 },
  });
  // Chrome acknowledges the server's SETTINGS after its first HEADERS frame (type 4, ACK flag)
  expect(openingFrames.indexOf('4:1')).toBeGreaterThan(openingFrames.indexOf('1:1'));
});

async function createH2Connection(
  sessionIdPrefix: string,
  url: string,
  configureSession?: (session: RequestSession) => void,
) {
  const hostUrl = new URL(url);
  const mitmServer = await MitmServer.start(certificateGenerator);
  Helpers.onClose(() => mitmServer.close());

  const session = createSession(mitmServer, sessionIdPrefix);
  configureSession?.(session);
  const sessionId = session.sessionId;
  const proxyCredentials = session.getProxyCredentials();
  const proxyHost = `http://${proxyCredentials}@localhost:${mitmServer.port}`;

  const mitmSocketSession = new MitmSocketSession(session.logger, {
    clientHelloId: 'chrome-115',
    rejectUnauthorized: false,
  });
  Helpers.needsClosing.push(mitmSocketSession);

  const tlsConnection = new MitmSocket(sessionId, session.logger, {
    host: 'localhost',
    port: hostUrl.port,
    servername: 'localhost',
    keepAlive: true,
    isSsl: url.startsWith('https'),
    proxyUrl: proxyHost,
  });
  Helpers.onClose(async () => tlsConnection.close());
  await tlsConnection.connect(mitmSocketSession);
  const client = http2.connect(url, {
    createConnection: () => tlsConnection.socket!,
  });
  Helpers.onClose(async () => client.close());
  return client;
}

let sessionCounter = 0;
function createSession(mitmProxy: MitmServer, sessionId = '') {
  sessionCounter += 1;
  TestLogger.testNumber = sessionCounter;
  const session = new RequestSession(
    `${sessionId}${sessionCounter}`,
    {},
    TestLogger.forTest(module),
  );
  mitmProxy.registerSession(session, false);
  Helpers.needsClosing.push(session);

  return session;
}

test('a reused connection forwards early push headers and trailers after an async check', async () => {
  const server = await Helpers.runHttp2Server((req, res) => {
    if (req.url === '/warm') return res.end('warm');
    res.stream.pushStream({ ':path': '/early' }, (error, stream) => {
      if (error) throw error;
      stream.respond({ ':status': 200, 'x-start': 'yes' }, { waitForTrailers: true });
      stream.once('wantTrailers', () => stream.sendTrailers({ 'x-end': 'yes' }));
      stream.end('content');
    });
    setTimeout(() => res.end('main'), 120);
  });
  const client = await createH2Connection('push-reused', server.baseUrl, session => {
    session.hook({
      shouldInterceptRequest: async url => {
        if (url.pathname === '/early') await new Promise(resolve => setTimeout(resolve, 20));
        return false;
      },
    });
  });
  await Helpers.readableToBuffer(client.request({ ':path': '/warm' }));
  const pushed = new Promise<Buffer>((resolve, reject) => {
    client.once('stream', stream => {
      stream.once('push', headers => {
        if (headers['x-start'] !== 'yes') reject(new Error('missing header'));
      });
      stream.once('trailers', headers => {
        trailer = headers['x-end'];
      });
      Helpers.readableToBuffer(stream).then(resolve, reject);
    });
  });
  let trailer: unknown;
  const main = Helpers.readableToBuffer(client.request({ ':path': '/main' }));
  expect((await pushed).toString()).toBe('content');
  expect(trailer).toBe('yes');
  expect((await main).toString()).toBe('main');
}, 5000);
