import { createPromise } from '@stag-org/commons/lib/utils';
import CertificateGenerator from '@stag-org/unblocked-agent-mitm-socket/lib/CertificateGenerator';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import * as http from 'http';
import { IncomingHttpHeaders } from 'http';
import { HttpProxyAgent } from 'http-proxy-agent';
import { AddressInfo, Server, Socket } from 'net';
import WebSocket = require('ws');
import env from '../env';
import CacheHandler from '../handlers/CacheHandler';
import HeadersHandler from '../handlers/HeadersHandler';
import HttpRequestHandler from '../handlers/HttpRequestHandler';
import HttpUpgradeHandler from '../handlers/HttpUpgradeHandler';
import RequestSession, {
  IRequestSessionRequestEvent,
  IRequestSessionResponseEvent,
} from '../handlers/RequestSession';
import { MitmProxy } from '../index';
import IBrowserRequestMatcher from '../interfaces/IBrowserRequestMatcher';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import BodyRecorder from '../lib/BodyRecorder';
import HttpResponseCache from '../lib/HttpResponseCache';
import MitmServer from '../lib/MitmProxy';
import { parseRawHeaders } from '../lib/Utils';

const mocks = {
  httpRequestHandler: {
    onRequest: vi.spyOn<any, any>(HttpRequestHandler.prototype, 'onRequest'),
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

let sessionCounter = 1;
beforeEach(() => {
  mocks.httpRequestHandler.onRequest.mockClear();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

describe('basic MitM tests', () => {
  it('should send request through proxy', async () => {
    const httpServer = await Helpers.runHttpServer();
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;

    const session = createSession(mitmServer);
    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(0);

    const res = await Helpers.httpGet(httpServer.url, proxyHost, session.getProxyCredentials());
    expect(res.includes('Hello')).toBeTruthy();
    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(1);

    await mitmServer.close();
  });

  it('should return http1 response headers through proxy', async () => {
    const httpServer = await Helpers.runHttpServer({
      addToResponse(response) {
        response.setHeader('x-test', ['1', '2']);
      },
    });
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;

    const session = createSession(mitmServer);
    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(0);

    let rawHeaders: string[] | null = null;
    const res = await Helpers.httpRequest(
      httpServer.url,
      'GET',
      proxyHost,
      session.getProxyCredentials(),
      {},
      getRes => {
        rawHeaders = getRes.rawHeaders;
      },
    );
    const headers = parseRawHeaders(rawHeaders!);
    expect(res.includes('Hello')).toBeTruthy();
    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(1);
    expect(headers['x-test']).toHaveLength(2);

    await mitmServer.close();
  });

  it('passes headers named like Object.prototype keys through untouched (#180)', async () => {
    let received: string[] = [];
    const httpServer = await Helpers.runHttpServer({
      // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
      handler(req, res) {
        received = req.rawHeaders;
        res.setHeader('constructor', 'from-server');
        res.setHeader('toString', 'also-from-server');
        res.end('Hello');
      },
    });
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;
    const session = createSession(mitmServer);

    let rawHeaders: string[] = [];
    const res = await Helpers.httpRequest(
      httpServer.url,
      'GET',
      proxyHost,
      session.getProxyCredentials(),
      { constructor: 'from-client', hasOwnProperty: 'also-from-client' },
      getRes => {
        rawHeaders = getRes.rawHeaders;
      },
    );
    expect(res).toBe('Hello');
    const sent = parseRawHeaders(received);
    expect(sent.constructor).toBe('from-client');
    expect(sent.hasOwnProperty).toBe('also-from-client');
    const headers = parseRawHeaders(rawHeaders);
    expect(headers.constructor).toBe('from-server');
    expect(headers.toString).toBe('also-from-server');

    await mitmServer.close();
  });

  it('should be able to man-in-the-middle an https request', async () => {
    const server = await Helpers.runHttpsServer((req, res1) => {
      return res1.end('Secure as anything!');
    });

    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;

    const session = createSession(mitmServer);
    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(0);

    env.allowInsecure = true;
    const res = await Helpers.httpGet(server.baseUrl, proxyHost, session.getProxyCredentials());
    expect(res.includes('Secure as anything!')).toBeTruthy();
    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(1);
    env.allowInsecure = false;
  });

  it('should send an https request through upstream proxy', async () => {
    const httpServer = await Helpers.runHttpServer();
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;
    const upstreamProxyHost = httpServer.url.replace(/\/$/, '');

    let upstreamProxyConnected = false;
    httpServer.on('connect', (req: http.IncomingMessage, socket: any) => {
      upstreamProxyConnected = true;
      socket.end();
    });

    const session = createSession(mitmServer, upstreamProxyHost);

    await Helpers.httpGet('https://ulixee.org', proxyHost, session.getProxyCredentials()).catch();

    expect(upstreamProxyConnected).toBeTruthy();
  });

  it('should support http calls through the mitm', async () => {
    let headers: IncomingHttpHeaders | undefined;
    const server = http
      // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
      .createServer((req, res) => {
        headers = req.headers;
        return res.end('Ok');
      })
      .listen(0)
      .unref();
    Helpers.onClose(
      () =>
        new Promise<void>(resolve => {
          server.close(() => resolve());
        }),
    );

    const serverPort = (server.address() as AddressInfo).port;

    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;

    const session = createSession(mitmServer);
    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(0);

    const res = await Helpers.httpGet(
      `http://localhost:${serverPort}`,
      proxyHost,
      session.getProxyCredentials(),
    );
    expect(res).toBe('Ok');
    expect(headers?.['proxy-authorization']).not.toBeTruthy();

    expect(mocks.httpRequestHandler.onRequest).toHaveBeenCalledTimes(1);
  });

  it('should strip proxy headers', async () => {
    const httpServer = await Helpers.runHttpServer({
      onRequest(url, method, headers1) {
        expect(url).toBe('/page1');
        expect(method).toBe('GET');
        expect(Object.keys(headers1).filter(x => x.startsWith('proxy-'))).toHaveLength(0);
        expect(headers1.last).toBe('1');
      },
    });
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;

    const session = createSession(mitmServer);

    await Helpers.httpGet(`${httpServer.url}page1`, proxyHost, session.getProxyCredentials(), {
      'proxy-authorization': `Basic ${Buffer.from(session.getProxyCredentials()).toString(
        'base64',
      )}`,
      last: '1',
    }).catch();

    await httpServer.close();
    await mitmServer.close();
  });

  it('should copy post data', async () => {
    const httpServer = await Helpers.runHttpServer();
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;
    const session = createSession(mitmServer);

    const requestFn = vi.fn();
    session.on('request', requestFn);
    const resourcePromise = new Promise<IRequestSessionRequestEvent>(resolve =>
      session.on('response', resolve),
    );
    await Helpers.httpRequest(
      `${httpServer.url}page2`,
      'POST',
      proxyHost,
      session.getProxyCredentials(),
      {
        'content-type': 'application/json',
      },
      undefined,
      Buffer.from(JSON.stringify({ gotData: true, isCompressed: 'no' })),
    );

    expect(requestFn).toHaveBeenCalledTimes(1);

    const resource = await resourcePromise;
    expect(resource.postData).toBeTruthy();
    expect(resource.postData.toString()).toBe(
      JSON.stringify({ gotData: true, isCompressed: 'no' }),
    );

    await httpServer.close();
    await mitmServer.close();
  });

  it('should support large post data', async () => {
    const httpServer = await Helpers.runHttpServer();
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;

    const session = createSession(mitmServer);

    const requestFn = vi.fn();
    session.on('request', requestFn);
    const proxyCredentials = session.getProxyCredentials();
    const buffers: Buffer[] = [];
    const copyBuffer = Buffer.from('ASDGASDFASDWERWER@#$%#$%#$%#$%#DSFSFGDBSDFGD$%^$%^$%');
    for (let i = 0; i <= 10e4; i += 1) {
      buffers.push(copyBuffer);
    }

    const largeBuffer = Buffer.concat(buffers);

    const resourcePromise = new Promise<IRequestSessionRequestEvent>(resolve =>
      session.on('response', resolve),
    );
    await Helpers.httpRequest(
      `${httpServer.url}page2`,
      'POST',
      proxyHost,
      proxyCredentials,
      {
        'content-type': 'application/json',
      },
      undefined,
      Buffer.from(JSON.stringify({ largeBuffer: largeBuffer.toString('hex') })),
    );

    const resource = await resourcePromise;

    expect(requestFn).toHaveBeenCalledTimes(1);
    expect(resource.postData.toString()).toBe(
      JSON.stringify({ largeBuffer: largeBuffer.toString('hex') }),
    );

    await httpServer.close();
    await mitmServer.close();
  });

  it('keeps a response body up to the session limit, and none of a larger one', async () => {
    const atLimit = Buffer.alloc(1000, 'a');
    const overLimit = Buffer.alloc(1001, 'b');
    const httpServer = await Helpers.runHttpServer({
      async handler(req, res) {
        const body = req.url === '/over' ? overLimit : atLimit;
        // in several chunks
        for (let i = 0; i < body.length; i += 300) {
          res.write(body.subarray(i, i + 300));
          await new Promise(setImmediate);
        }
        res.end();
      },
    });
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;
    const session = createSession(mitmServer);
    session.maxRecordedBodyBytes = 1000;

    const responses: IRequestSessionResponseEvent[] = [];
    const gotResponses = createPromise<void>();
    session.on('response', event => {
      responses.push(event);
      if (responses.length === 2) gotResponses.resolve();
    });

    const credentials = session.getProxyCredentials();
    await expect(Helpers.httpGet(`${httpServer.url}at`, proxyHost, credentials)).resolves.toBe(
      atLimit.toString(),
    );
    // the client still gets all of it
    await expect(Helpers.httpGet(`${httpServer.url}over`, proxyHost, credentials)).resolves.toBe(
      overLimit.toString(),
    );
    await gotResponses.promise;

    const [kept, notKept] = responses;
    expect(kept.url.pathname).toBe('/at');
    expect(kept.body).toEqual(atLimit);
    expect(kept.response.bodyTooLargeToRecord).toBeUndefined();

    expect(notKept.url.pathname).toBe('/over');
    expect(notKept.body).toBeNull();
    expect(notKept.response.bodyTooLargeToRecord).toBe(true);
    expect(notKept.response.bodyBytes).toBe(1001);

    await httpServer.close();
    await mitmServer.close();
  });

  it('keeps a request body up to the session limit, and none of a larger one', async () => {
    const received: Buffer[] = [];
    const httpServer = await Helpers.runHttpServer({
      async handler(req, res) {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk);
        received.push(Buffer.concat(chunks));
        res.end('ok');
      },
    });
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;
    const session = createSession(mitmServer);
    session.maxRecordedBodyBytes = 1000;

    const responses: IRequestSessionResponseEvent[] = [];
    session.on('response', event => responses.push(event));

    const atLimit = Buffer.alloc(1000, 'a');
    const overLimit = Buffer.alloc(1001, 'b');
    const credentials = session.getProxyCredentials();
    for (const body of [atLimit, overLimit]) {
      const responsePromise = new Promise(resolve => session.once('response', resolve));
      await Helpers.httpRequest(
        httpServer.url,
        'POST',
        proxyHost,
        credentials,
        {},
        undefined,
        body,
      );
      await responsePromise;
    }

    // the website still gets all of it
    expect(received).toEqual([atLimit, overLimit]);

    const [kept, notKept] = responses;
    expect(kept.postData).toEqual(atLimit);
    expect(kept.request.postDataTooLargeToRecord).toBeUndefined();

    expect(notKept.postData).toBeUndefined();
    expect(notKept.request.postDataTooLargeToRecord).toBe(true);

    await httpServer.close();
    await mitmServer.close();
  });

  it('does not put a response body over the limit in the response cache', () => {
    const wasEnabled = CacheHandler.isEnabled;
    CacheHandler.isEnabled = true;
    try {
      const responseCache = new HttpResponseCache();
      const cacheResponse = (path: string, chunks: Buffer[]): void => {
        const ctx = {
          method: 'GET',
          status: 200,
          requestHeaders: {},
          url: new URL(`https://example.org${path}`),
          didInterceptResource: false,
          responseHeaders: { ETag: '"1"' },
          requestSession: { maxRecordedBodyBytes: 10 },
          setState() {},
        } as unknown as IMitmRequestContext;
        const cacheHandler = new CacheHandler(responseCache, ctx);
        for (const chunk of chunks) cacheHandler.onResponseData(chunk);
        cacheHandler.onResponseEnd();
      };

      cacheResponse('/at', [Buffer.from('12345'), Buffer.from('67890')]);
      cacheResponse('/over', [Buffer.from('12345'), Buffer.from('678901')]);

      expect(responseCache.get('https://example.org/at')?.file.toString()).toBe('1234567890');
      expect(responseCache.get('https://example.org/over')).toBeNull();
    } finally {
      CacheHandler.isEnabled = wasEnabled;
    }
  });

  it('records a body that arrives in many small chunks exactly', () => {
    const recorder = new BodyRecorder(100e3);
    const expected: Buffer[] = [];
    for (let i = 0; i < 50e3; i += 1) {
      const chunk = Buffer.from([i % 256]);
      expected.push(chunk);
      recorder.add(chunk);
    }
    expect(recorder.isTooLarge).toBe(false);
    expect(recorder.body).toEqual(Buffer.concat(expected));
  });

  it('reads a response body only as fast as the client reads it', async () => {
    const chunk = Buffer.alloc(64 * 1024, 'a');
    const totalBytes = 64 * 1024 * 1024;
    const sent = { bytes: 0, isDone: false };
    const httpServer = await Helpers.runHttpServer({
      async handler(req, res) {
        res.setHeader('content-length', totalBytes);
        while (sent.bytes < totalBytes && !res.destroyed) {
          sent.bytes += chunk.length;
          if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve));
        }
        res.end();
        sent.isDone = true;
      },
    });
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;
    const session = createSession(mitmServer);

    const url = new URL(`${httpServer.url}large`);
    const agent = Helpers.getProxyAgent(url, proxyHost, session.getProxyCredentials());
    // a client that doesn't read the body yet
    const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
      http.get(url, { agent }, resolve).on('error', reject);
    });
    const sentWhileNotReading = await waitForSteadyCount(() => sent.bytes);
    expect(sent.isDone).toBe(false);
    expect(sentWhileNotReading).toBeLessThan(totalBytes / 2);

    let receivedBytes = 0;
    for await (const received of response) receivedBytes += received.length;
    expect(receivedBytes).toBe(totalBytes);
    expect(sent.isDone).toBe(true);

    await httpServer.close();
    await mitmServer.close();
  });

  it('reads a request body only as fast as the website reads it', async () => {
    const totalBytes = 64 * 1024 * 1024;
    const canRead = createPromise<void>();
    let receivedBytes = 0;
    const httpServer = await Helpers.runHttpServer({
      async handler(req, res) {
        // the website doesn't read the body yet
        await canRead.promise;
        for await (const received of req) receivedBytes += received.length;
        res.end('ok');
      },
    });
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const session = createSession(mitmServer);

    const url = new URL(`${httpServer.url}upload`);
    // straight to the proxy: http-proxy-agent rewrites the start of what was written before it connected
    const request = http.request({
      host: 'localhost',
      port: mitmServer.port,
      method: 'POST',
      path: url.href,
      headers: {
        host: url.host,
        'proxy-authorization': `Basic ${Buffer.from(session.getProxyCredentials()).toString('base64')}`,
        'content-length': totalBytes,
      },
    });
    const responsePromise = new Promise<http.IncomingMessage>((resolve, reject) => {
      request.on('response', resolve).on('error', reject);
    });
    const chunk = Buffer.alloc(64 * 1024, 'a');
    const sent = { bytes: 0, isDone: false };
    void (async () => {
      while (sent.bytes < totalBytes && !request.destroyed) {
        sent.bytes += chunk.length;
        if (!request.write(chunk)) await new Promise(resolve => request.once('drain', resolve));
      }
      request.end();
      sent.isDone = true;
    })();

    const sentWhileNotReading = await waitForSteadyCount(() => sent.bytes);
    expect(sent.isDone).toBe(false);
    expect(sentWhileNotReading).toBeLessThan(totalBytes / 2);

    canRead.resolve();
    const response = await responsePromise;
    let body = '';
    for await (const received of response) body += received;
    expect(body).toBe('ok');
    expect(receivedBytes).toBe(totalBytes);

    await httpServer.close();
    await mitmServer.close();
  });

  it('should modify websocket upgrade headers', async () => {
    const httpServer = await Helpers.runHttpServer();
    const mitmServer = await MitmServer.start(certificateGenerator);
    const upgradeSpy = vi.spyOn(HttpUpgradeHandler.prototype, 'onUpgrade');
    const requestSpy = vi.spyOn(HttpRequestHandler.prototype, 'onRequest');
    Helpers.needsClosing.push(mitmServer);

    const serverMessages: WebSocket.Data[] = [];
    const serverMessagePromise = createPromise();
    const wsServer = new WebSocket.Server({ noServer: true });
    const session = createSession(mitmServer);
    session.hook({
      beforeHttpResponse: async ctx => {
        ctx.responseHeaders!['X-Upgrade-Test'] = 'modified';
      },
    });

    httpServer.server.on('upgrade', (request, socket, head) => {
      expect(request.headers).not.toHaveProperty('proxy-authorization');

      wsServer.handleUpgrade(request, socket as Socket, head, async (ws: WebSocket) => {
        ws.on('message', msg => {
          expect(msg.toString()).toMatch(/Hi\d+/);
          serverMessages.push(msg);
          if (serverMessages.length === 20) serverMessagePromise.resolve();
        });
        for (let i = 0; i < 20; i += 1) {
          ws.send(`Message${i}`);
          await new Promise(setImmediate);
        }
      });
    });

    const proxyUrl = `http://${session.getProxyCredentials()}@localhost:${mitmServer.port}`;
    const wsClient = new WebSocket(`ws://localhost:${httpServer.port}`, {
      agent: new HttpProxyAgent(proxyUrl),
    });

    let receivedHeader: unknown;
    wsClient.on('upgrade', res => {
      receivedHeader = res.headers['x-upgrade-test'];
    });
    Helpers.onClose(async () => wsClient.close());

    const messagePromise = createPromise();
    const msgs: WebSocket.Data[] = [];
    wsClient.on('open', async () => {
      wsClient.on('message', msg => {
        expect(msg.toString()).toMatch(/Message\d+/);
        msgs.push(msg);
        if (msgs.length === 20) {
          messagePromise.resolve();
        }
      });
      for (let i = 0; i < 20; i += 1) {
        wsClient.send(`Hi${i}`);
        await new Promise(setImmediate);
      }
    });
    await messagePromise.promise;
    await serverMessagePromise;
    expect(receivedHeader).toBe('modified');
    expect(upgradeSpy).toHaveBeenCalledTimes(1);
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it('closes both sides when a WebSocket response hook rejects', async () => {
    const server = await Helpers.runHttpServer();
    const proxy = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(proxy);
    const session = createSession(proxy);
    const failed = vi.fn();
    session.on('http-error', failed);
    session.hook({
      beforeHttpResponse: async () => {
        throw new Error('rejected response');
      },
    });
    const closed = createPromise();
    server.server.on('upgrade', (_request, socket) => {
      socket.on('error', () => {});
      socket.on('close', () => closed.resolve());
      socket.resume();
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
      );
    });
    const target = `http://${session.getProxyCredentials()}@localhost:${proxy.port}`;
    const ws = new WebSocket(`ws://localhost:${server.port}`, {
      agent: new HttpProxyAgent(target),
    });
    ws.on('error', () => {});
    await Promise.all([closed.promise, new Promise(resolve => ws.once('close', resolve))]);
    expect(failed).toHaveBeenCalledTimes(1);
  }, 5000);

  it('should intercept requests', async () => {
    mocks.HeadersHandler.determineResourceType.mockRestore();
    const httpServer = await Helpers.runHttpServer();
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const proxyHost = `http://localhost:${mitmServer.port}`;

    const session = createSession(mitmServer, undefined, {
      determineResourceType(resource: IHttpResourceLoadDetails) {
        resource.resourceType = 'Document';
      },
      resolveBrowserRequest() {},
      cancelPending() {},
      onInitialize() {},
    });
    const beforeHttpHook = vi.fn();
    session.hook({ beforeHttpRequest: beforeHttpHook });
    const onresponse = vi.fn();
    const onError = vi.fn();
    session.on('response', onresponse);
    session.on('http-error', onError);

    const proxyCredentials = session.getProxyCredentials();

    await Helpers.httpGet(`${httpServer.url}page1`, proxyHost, proxyCredentials);

    expect(beforeHttpHook).toHaveBeenCalledTimes(1);
    expect(onresponse).toHaveBeenCalledTimes(1);

    const [responseEvent] = onresponse.mock.calls[0];
    const { request, response, wasCached, resourceType, body } = responseEvent;
    expect(body).toBeInstanceOf(Buffer);
    expect(body.toString()).toBeTruthy();
    expect(response).toBeTruthy();
    expect(request.url).toBe(`${httpServer.url}page1`);
    expect(resourceType).toBe('Document');
    expect(response.remoteAddress).toContain(`${httpServer.port}`);
    expect(wasCached).toBe(false);
    session.interceptorHandlers.push({
      urls: [/\/local-only$/],
      handlerFn: async (_url, _type, _request, res) => {
        (res as http.ServerResponse).write('handled ');
        res.end(Buffer.from('locally'));
        return true;
      },
    });
    await expect(
      Helpers.httpGet(`${httpServer.url}local-only`, proxyHost, proxyCredentials),
    ).resolves.toBe('handled locally');
    expect(onresponse.mock.calls.at(-1)?.[0].wasIntercepted).toBe(true);
    const local = onresponse.mock.calls.at(-1)?.[0];
    expect(local.body.toString()).toBe('handled locally');
    expect(local.response.bodyBytes).toBe(Buffer.byteLength('handled locally'));
    session.interceptorHandlers.push({ urls: [/\/default-only$/] });
    await Helpers.httpGet(`${httpServer.url}default-only`, proxyHost, proxyCredentials);
    const empty = onresponse.mock.calls.at(-1)?.[0];
    expect(empty.response.statusCode).toBe(200);
    expect(empty.response.bodyBytes).toBe(0);
    expect(empty.response.headers['Content-Type']).toBe('text/html');
    expect(onError).not.toHaveBeenCalled();
    mocks.HeadersHandler.determineResourceType.mockImplementation(async () => ({}) as any);

    await httpServer.close();
    await mitmServer.close();
  });

  it.each([
    ['CONNECT', 'CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n'],
    [
      'websocket upgrade',
      'GET http://example.org/ws HTTP/1.1\r\nHost: example.org\r\nConnection: Upgrade\r\n' +
        'Upgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
    ],
  ])(
    'should survive a client resetting an unauthenticated %s socket',
    async (_kind, rawRequest) => {
      const mitmServer = await MitmServer.start(certificateGenerator);
      Helpers.needsClosing.push(mitmServer);

      // Node hands CONNECT and upgrade sockets to the proxy without its own error handler. Chrome
      // gets a 407 here first, and resets the socket if the page or browser closes meanwhile.
      const serverSocketClosed = createPromise<void>();
      const onSocket = (_req: http.IncomingMessage, socket: Socket): void => {
        socket.once('close', () => serverSocketClosed.resolve());
      };
      (mitmServer as any).httpServer.prependListener('connect', onSocket);
      (mitmServer as any).httpServer.prependListener('upgrade', onSocket);

      const client = new Socket();
      const gotResponse = createPromise<string>();
      client.once('data', data => gotResponse.resolve(data.toString()));
      client.on('error', () => null);
      client.connect(mitmServer.port!, 'localhost', () => client.write(rawRequest));

      expect(await gotResponse.promise).toMatch(/^HTTP\/1.1 407/);
      // a reset (RST) makes the proxy's next read fail with ECONNRESET
      client.resetAndDestroy();
      await serverSocketClosed.promise;
      // let any 'error' event from the reset surface inside this test
      await new Promise(setImmediate);
      await mitmServer.close();
    },
  );

  it.each([
    ['CONNECT', 'CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n'],
    ['http', 'GET http://example.org/ HTTP/1.1\r\nHost: example.org\r\n'],
    [
      'websocket upgrade',
      'GET http://example.org/ws HTTP/1.1\r\nHost: example.org\r\nConnection: Upgrade\r\n' +
        'Upgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n',
    ],
  ])(
    'should answer a %s request with a malformed Proxy-Authorization header with a 407',
    async (_kind, rawRequest) => {
      const mitmServer = await MitmServer.start(certificateGenerator);
      Helpers.needsClosing.push(mitmServer);

      const client = new Socket();
      const gotResponse = createPromise<string>(5e3, 'No response from the proxy');
      client.once('data', data => gotResponse.resolve(data.toString()));
      client.on('error', () => null);
      client.connect(mitmServer.port!, 'localhost', () =>
        client.write(`${rawRequest}Proxy-Authorization: Basic\r\n\r\n`),
      );

      try {
        expect(await gotResponse.promise).toMatch(/^HTTP\/1.1 407/);
      } finally {
        client.destroy();
        await mitmServer.close();
      }
    },
  );
});

/** The count once it has stopped changing for half a second (or after 20 seconds). */
async function waitForSteadyCount(getCount: () => number): Promise<number> {
  let last = -1;
  for (let i = 0; i < 100; i += 1) {
    const count = getCount();
    if (count === last) return count;
    last = count;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return getCount();
}

describe('MitM proxy access', () => {
  it('releases the first listener if a later bind fails', async () => {
    const proxy = new MitmServer({ certificateGenerator });
    vi.spyOn((proxy as any).httpsServer, 'listen').mockImplementationOnce(() => {
      throw new Error('bind failure');
    });
    await expect((proxy as any).listen()).rejects.toThrow('bind failure');
    expect(proxy.httpPort).toBeUndefined();
    expect((proxy as any).httpServer.listening).toBe(false);
  });

  it('refuses closed sessions and shuts down an orphaned dedicated proxy', async () => {
    const proxy = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(proxy);
    const closed = { isClosing: true } as any;
    expect(() => proxy.registerSession(closed, false)).toThrow(/closed/);
    expect(proxy.httpPort).toBeTruthy();
    expect(() => proxy.registerSession(closed, true)).toThrow(/closed/);
    expect(proxy.httpPort).toBeUndefined();
  });

  it('returns a terminal response while the request session closes', async () => {
    const proxy = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(proxy);
    const session = createSession(proxy);
    const response = { writeHead: vi.fn(), end: vi.fn() };
    vi.spyOn(proxy as any, 'readSessionId').mockReturnValue(session.sessionId);
    await session.close();
    await (proxy as any).onHttpRequest(false, { headers: {}, socket: {} }, response);
    expect(response.writeHead).toHaveBeenCalledWith(503);
    expect(response.end).toHaveBeenCalledOnce();
  });
  it('should listen on the loopback address only', async () => {
    const listenSpy = vi.spyOn(Server.prototype, 'listen');
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    // the host the proxy asks for, whatever the test environment does with the call
    const requestedHosts = (listenSpy.mock.calls as any[][]).map(([options, host]) =>
      typeof options === 'object' ? options?.host : host,
    );
    listenSpy.mockRestore();

    expect(requestedHosts).toEqual(['127.0.0.1', '127.0.0.1', '127.0.0.1']);
    for (const server of ['httpServer', 'httpsServer', 'http2Server']) {
      expect(((mitmServer as any)[server].address() as AddressInfo).address).toBe('127.0.0.1');
    }
  });

  it('should require the session password on a shared proxy', async () => {
    const httpServer = await Helpers.runHttpServer();
    const httpsServer = await Helpers.runHttpsServer((req, res) => res.end('Secure'));
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    sessionCounter += 1;
    const session = new RequestSession(
      `${sessionCounter}`,
      {},
      TestLogger.forTest(module),
      undefined,
      undefined,
      true,
    );
    mitmServer.registerSession(session, false);
    Helpers.needsClosing.push(session);

    for (const credentials of [null, `ulixee:${session.sessionId}`]) {
      const authorization = credentials
        ? `Proxy-Authorization: Basic ${Buffer.from(credentials).toString('base64')}\r\n`
        : '';
      const host = `localhost:${httpServer.port}`;
      for (const request of [
        `CONNECT ${host} HTTP/1.1\r\nHost: ${host}\r\n${authorization}\r\n`,
        `GET ${httpServer.url} HTTP/1.1\r\nHost: ${host}\r\n${authorization}\r\n`,
      ]) {
        await expect(readProxyResponse(mitmServer.port!, request)).resolves.toMatch(
          /^HTTP\/1.1 407/,
        );
      }
    }

    const proxyHost = `http://localhost:${mitmServer.port}`;
    const credentials = session.getProxyCredentials();
    await expect(Helpers.httpGet(httpServer.url, proxyHost, credentials)).resolves.toContain(
      'Hello',
    );
    await expect(Helpers.httpGet(httpsServer.baseUrl, proxyHost, credentials)).resolves.toBe(
      'Secure',
    );
  });

  it('should only match a tunnel port for a loopback peer', async () => {
    const mitmServer = await MitmServer.start(certificateGenerator);
    Helpers.needsClosing.push(mitmServer);
    const session = createSession(mitmServer);
    const loopback = new Socket();
    Object.defineProperty(loopback, 'localPort', { value: 40001 });
    (mitmServer as any).registerProxySession(loopback, session.sessionId);

    const readSessionId = (remoteAddress: string): string | undefined =>
      (mitmServer as any).readSessionId({}, 40001, remoteAddress);
    expect(readSessionId('127.0.0.1')).toBe(session.sessionId);
    expect(readSessionId('::ffff:127.0.0.1')).toBe(session.sessionId);
    expect(readSessionId('192.0.2.10')).toBeUndefined();
    loopback.emit('close');
    expect(readSessionId('127.0.0.1')).toBeUndefined();
  });
});

function readProxyResponse(port: number, rawRequest: string): Promise<string> {
  const response = createPromise<string>();
  const client = new Socket();
  client.once('data', data => response.resolve(data.toString()));
  client.once('error', response.reject);
  client.connect(port, 'localhost', () => client.write(rawRequest));
  return response.promise.finally(() => client.destroy());
}

function createSession(
  mitmProxy: MitmServer,
  upstreamProxyUrl?: string,
  browserMatcher?: IBrowserRequestMatcher,
) {
  sessionCounter += 1;
  TestLogger.testNumber = sessionCounter;
  const session = new RequestSession(
    `${sessionCounter}`,
    {},
    TestLogger.forTest(module),
    upstreamProxyUrl,
  );
  session.browserRequestMatcher = browserMatcher;
  mitmProxy.registerSession(session, false);
  Helpers.needsClosing.push(session);

  return session;
}
