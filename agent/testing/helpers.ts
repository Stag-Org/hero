import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import Logger from '@stag-org/commons/lib/Logger';
import { createPromise } from '@stag-org/commons/lib/utils';
import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import MitmSocketSession from '@stag-org/unblocked-agent-mitm-socket/lib/MitmSocketSession';
import MitmEnv from '@stag-org/unblocked-agent-mitm/env';
import * as Fs from 'fs';
import * as http from 'http';
import { IncomingMessage, RequestListener, Server } from 'http';
import { HttpProxyAgent } from 'http-proxy-agent';
import * as http2 from 'http2';
import * as https from 'https';
import { Agent } from 'https';
import { HttpsProxyAgent } from 'https-proxy-agent';
import * as net from 'net';
import * as Path from 'path';
import * as querystring from 'querystring';
import * as stream from 'stream';
import * as tls from 'tls';
import * as Url from 'url';
import { URL } from 'url';
import KoaMulter = require('@koa/multer');
import KoaRouter = require('@koa/router');
import Koa = require('koa');
import { Helpers, TestLogger } from './index';

const { log } = Logger(module);

// Keep fixture servers referenced until cleanup so Vitest can detect a missing close.
export const needsClosing: { close: () => Promise<any> | void; onlyCloseOnFinal?: boolean }[] = [];

export interface ITestKoaServer extends KoaRouter {
  close: () => void;
  server: http.Server;
  koa: Koa;
  isClosing?: boolean;
  onlyCloseOnFinal?: boolean;
  baseHost: string;
  baseUrl: string;
  upload: KoaMulter.Instance;
}

export interface ITestHttpServer<T> {
  isClosing: boolean;
  onlyCloseOnFinal: boolean;
  url: string;
  port: number;
  baseUrl: string;
  close: () => Promise<any>;
  on: (eventName: string, fn: (...args: any[]) => void) => any;
  server: T;
}

export async function runKoaServer(onlyCloseOnFinal = true): Promise<ITestKoaServer> {
  const koa = new Koa();
  const router = new KoaRouter() as ITestKoaServer;
  const exampleOrgPath = Path.join(__dirname, 'html', 'example.org.html');
  const exampleOrgHtml = Fs.readFileSync(exampleOrgPath, 'utf-8');
  const upload = KoaMulter(); // note you can pass `multer` options here

  koa.use(router.routes()).use(router.allowedMethods());
  koa.on('error', error => log.warn('Koa error', { error } as any));

  const server = await new Promise<Server>(resolve => {
    const koaServer = koa.listen(() => {
      resolve(koaServer);
    });
  });

  const destroyer = destroyServerFn(server);

  const port = (server.address() as net.AddressInfo).port;
  router.baseHost = `localhost:${port}`;
  router.baseUrl = `http://${router.baseHost}`;

  router.get('/', ctx => {
    ctx.body = exampleOrgHtml;
  });

  router.close = () => {
    if (router.isClosing) {
      return;
    }
    router.isClosing = true;
    return destroyer();
  };
  router.onlyCloseOnFinal = onlyCloseOnFinal;
  needsClosing.push(router);
  router.koa = koa;
  router.server = server;
  router.upload = upload;

  return router;
}

export function sslCerts(): { key: Buffer; cert: Buffer } {
  return {
    key: Fs.readFileSync(`${__dirname}/certs/key.pem`),
    cert: Fs.readFileSync(`${__dirname}/certs/cert.pem`),
  };
}

export async function runHttpsServer(
  handler: RequestListener,
  onlyCloseOnFinal = false,
): Promise<ITestHttpServer<https.Server>> {
  const options = {
    ...sslCerts(),
  };

  const server = https.createServer(options, handler).listen(0);
  await new Promise(resolve => server.once('listening', resolve));

  const destroyServer = destroyServerFn(server);

  bindSslListeners(server);
  const port = (server.address() as net.AddressInfo).port;
  const baseUrl = `https://localhost:${port}`;
  const httpServer: ITestHttpServer<https.Server> = {
    isClosing: false,
    on(eventName, fn) {
      server.on(eventName, fn);
    },
    close(): Promise<void> {
      if (httpServer.isClosing) {
        return Promise.resolve();
      }
      httpServer.isClosing = true;
      return destroyServer();
    },
    onlyCloseOnFinal,
    baseUrl,
    url: `${baseUrl}/`,
    port,
    server,
  };

  needsClosing.push(httpServer);

  return httpServer;
}

export async function runHttpServer(
  params: {
    onRequest?: (url: string, method: string, headers: http.IncomingHttpHeaders) => void;
    handler?: (req: http.IncomingMessage, res: http.ServerResponse) => void;
    onPost?: (body: string) => void;
    addToResponse?: (response: http.ServerResponse) => void;
    onlyCloseOnFinal?: boolean;
  } = {},
): Promise<ITestHttpServer<http.Server>> {
  const { onRequest, onPost, addToResponse, handler } = params;
  const server = http.createServer();
  const destroyServer = destroyServerFn(server);
  server.on('request', async (request, response) => {
    if (handler) return handler(request, response);
    if (onRequest) onRequest(request.url ?? '/', request.method ?? 'GET', request.headers);
    if (addToResponse) addToResponse(response);

    let pageBody = 'Hello';
    const requestUrl = Url.parse(request.url ?? '/');
    if (requestUrl.pathname === '/') {
      return response.end(`<html><head></head><body>Hello world</body></html>`);
    }
    if (requestUrl.pathname === '/page1') {
      if (request.method === 'OPTIONS') {
        response.writeHead(200, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET',
          'Access-Control-Allow-Headers': 'X-Custom-Header',
        });
        return response.end('');
      }
      return response.end(
        `<html><head></head><body>
<form action="/page2" method="post"><input type="text" id="input" name="thisText"/><input type="submit" id="submit-button" name="submit"/></form>
</body></html>`,
      );
    }
    if (requestUrl.pathname === '/page2' && request.method === 'POST') {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
      }
      // biome-ignore lint/suspicious/noShadow: the inner name is the one meant here
      const params = querystring.parse(body);
      pageBody = params.thisText as string;
      if (onPost) onPost(params.thisText as string);
    }
    response.end(`<html><head></head><body>${pageBody}</body></html>`);
  });
  server.listen();
  await new Promise(resolve => server.once('listening', resolve));
  const port = (server.address() as net.AddressInfo).port;

  const baseUrl = `http://localhost:${port}`;
  const httpServer: ITestHttpServer<http.Server> = {
    isClosing: false,
    onlyCloseOnFinal: params.onlyCloseOnFinal ?? false,
    on(eventName, fn) {
      server.on(eventName, fn);
    },
    close() {
      if (httpServer.isClosing) {
        return Promise.resolve();
      }
      httpServer.isClosing = true;
      return destroyServer();
    },
    baseUrl,
    url: `${baseUrl}/`,
    port,
    server,
  };

  needsClosing.push(httpServer);

  return httpServer;
}

export function httpRequest(
  urlStr: string,
  method: string,
  proxyHost: string,
  proxyAuth?: string,
  headers: { [name: string]: string } = {},
  response?: (res: IncomingMessage) => any,
  postData?: Buffer,
): Promise<string> {
  const createdPromise = createPromise();
  const { promise, resolve, reject } = createdPromise;
  const url = new URL(urlStr);
  const urlPort = extractPort(url);
  const urlPath = [url.pathname, url.search].join('');
  const options: any = {
    host: url.hostname,
    port: urlPort,
    method,
    path: urlPath,
    headers: headers || {},
    rejectUnauthorized: false,
  };

  if (proxyHost) {
    options.agent = getProxyAgent(url, proxyHost, proxyAuth);
  }

  const client = url.protocol === 'https:' ? https : http;
  const req = client.request(options, (res): void => {
    if (createdPromise.isResolved) return;
    if (response) response(res);
    resolve(readResponseBody(res));
  });
  req.on('error', reject);
  if (postData) req.write(postData);
  req.end();

  return promise;
}

export function getProxyAgent(url: URL, proxyHost: string, auth?: string): Agent {
  const proxyUrl = new URL(proxyHost);
  if (auth) {
    proxyUrl.username = auth.split(':')[0];
    proxyUrl.password = auth.split(':')[1];
  }
  return url.protocol === 'https:' ? new HttpsProxyAgent(proxyUrl) : new HttpProxyAgent(proxyUrl);
}

export function httpGet(
  urlStr: string,
  proxyHost: string,
  proxyAuth?: string,
  headers: { [name: string]: string } = {},
) {
  return httpRequest(urlStr, 'GET', proxyHost, proxyAuth, headers);
}

export async function http2Get(
  host: string,
  headers: { [':path']: string; [name: string]: string },
  // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
  sessionId: string,
  proxyUrl?: string,
): Promise<string> {
  const hostUrl = new URL(host);
  const socketSession = new MitmSocketSession(TestLogger.forTest(module.parent ?? module), {
    clientHelloId: 'Chrome79',
    rejectUnauthorized: false,
  });
  Helpers.needsClosing.push(socketSession);

  const tlsConnection = getTlsConnection(
    Number(hostUrl.port || 443),
    hostUrl.hostname,
    false,
    proxyUrl,
  );
  Helpers.onClose(() => tlsConnection.close());
  await tlsConnection.connect(socketSession);

  const tlsSocket = tlsConnection.socket;
  if (!tlsSocket) throw new Error(`The TLS connection to ${host} has no socket.`);
  const client = http2.connect(host, {
    createConnection: () => tlsSocket,
  });
  Helpers.onClose(() => client.close());
  return await readHttp2Response(client, headers);
}

export async function readHttp2Response(
  client: http2.ClientHttp2Session,
  headers: http2.OutgoingHttpHeaders,
): Promise<string> {
  const responseStream = client.request(headers);
  const ready = createPromise<void>(10e3, 'Timeout waiting for HTTP/2 response headers');
  const onHeaders = (): void => ready.resolve();
  const onInterrupted = (): void =>
    ready.reject(new Error('HTTP/2 stream closed before response headers'));
  responseStream.once('response', onHeaders);
  responseStream.once('aborted', onInterrupted);
  responseStream.once('close', onInterrupted);
  responseStream.once('error', ready.reject);
  client.once('error', ready.reject);
  try {
    await ready.promise;
  } catch (error) {
    responseStream.destroy();
    throw error;
  } finally {
    responseStream.off('response', onHeaders);
    responseStream.off('aborted', onInterrupted);
    responseStream.off('close', onInterrupted);
    responseStream.off('error', ready.reject);
    client.off('error', ready.reject);
  }
  return (await readableToBuffer(responseStream)).toString();
}

export async function runHttp2Server(
  handler: (request: http2.Http2ServerRequest, response: http2.Http2ServerResponse) => void,
): Promise<ITestHttpServer<http2.Http2SecureServer>> {
  const h2ServerStarted = createPromise();
  const sessions = new Set<http2.ServerHttp2Session>();
  const server = http2.createSecureServer(sslCerts(), handler).listen(0, () => {
    h2ServerStarted.resolve();
  });
  bindSslListeners(server);
  const closeServer = destroyServerFn(server);
  server.on('session', session => {
    sessions.add(session);
    session.once('close', () => sessions.delete(session));
  });
  await h2ServerStarted.promise;
  const port = (server.address() as net.AddressInfo).port;

  const baseUrl = `https://localhost:${port}`;
  const httpServer: ITestHttpServer<http2.Http2SecureServer> = {
    isClosing: false,
    onlyCloseOnFinal: false,
    on(eventName, fn) {
      server.on(eventName, fn);
    },
    close() {
      if (httpServer.isClosing) {
        return Promise.resolve();
      }
      httpServer.isClosing = true;
      for (const session of sessions) {
        session.socket?.unref();
        session.destroy();
      }
      // Destroy raw connections too, including peers still negotiating TLS.
      return closeServer();
    },
    baseUrl,
    url: `${baseUrl}/`,
    port,
    server,
  };
  needsClosing.push(httpServer);
  return httpServer;
}

export function httpGetWithSocket(
  url: string,
  clientOptions: https.RequestOptions,
  socket: net.Socket,
): Promise<string> {
  const onSocketClose = (): void => rejectSocket(new Error('Socket closed before response'));
  let rejectSocket: (err: Error) => void;
  const result = new Promise<string>((resolve, reject) => {
    rejectSocket = reject;
    socket.once('close', onSocketClose);
    socket.once('error', reject);
    const request = https.get(
      url,
      {
        ...clientOptions,
        // no agent: Node uses createConnection directly (undefined acts like null here)
        agent: undefined,
        createConnection: () => socket,
      },
      res => resolve(readResponseBody(res)),
    );
    request.on('error', reject);
  });
  return result.finally(() => {
    socket.off('close', onSocketClose);
    socket.off('error', rejectSocket);
  });
}

async function readResponseBody(res: IncomingMessage): Promise<string> {
  // The async iterator rejects on a premature close. Decode only once, after the last byte.
  const body = await readableToBuffer(res);
  return body.toString('utf8');
}

let sessionId = 0;

export function getTlsConnection(
  serverPort: number,
  host = 'localhost',
  isWebsocket = false,
  proxyUrl?: string,
): MitmSocket {
  const tlsConnection = new MitmSocket(
    `session${(sessionId += 1)}`,
    TestLogger.forTest(module.parent ?? module),
    {
      host,
      port: String(serverPort),
      servername: host,
      isWebsocket,
      isSsl: true,
      proxyUrl,
    },
  );
  Helpers.onClose(() => tlsConnection.close());
  return tlsConnection;
}

export function getLogo(): Buffer {
  return Fs.readFileSync(`${__dirname}/html/img.png`);
}

export async function readableToBuffer(res: stream.Readable): Promise<Buffer> {
  const buffer: Buffer[] = [];
  for await (const data of res) {
    buffer.push(data);
  }
  return Buffer.concat(buffer);
}

export async function beforeEach(): Promise<void> {
  TestLogger.testNumber += 1;
}

export function afterEach(): Promise<void> {
  return closeAll(false);
}

export async function afterAll(): Promise<void> {
  await closeAll(true);
}

async function closeAll(isFinal = false): Promise<void> {
  const closeList = [...needsClosing];
  needsClosing.length = 0;

  await Promise.all(
    closeList.map(async (toClose, i) => {
      if (!toClose.close) {
        console.log('Error closing', { closeIndex: i });
        return;
      }
      if (toClose.onlyCloseOnFinal && !isFinal) {
        needsClosing.push(toClose);
        return;
      }

      try {
        await toClose.close();
      } catch (err) {
        if (err instanceof CanceledPromiseError) return;
        console.log('Error shutting down', err);
      }
    }),
  );
}

function bindSslListeners(server: tls.Server): void {
  if (MitmEnv.sslKeylogFile) {
    const logFile = Fs.createWriteStream(MitmEnv.sslKeylogFile, { flags: 'a' });
    server.on('keylog', line => logFile.write(line));
  }
}

export function onClose(closeFn: (() => Promise<any>) | (() => any), onlyCloseOnFinal = false) {
  needsClosing.push({ close: closeFn, onlyCloseOnFinal });
}

function extractPort(url: URL) {
  if (url.port) return url.port;
  if (url.protocol === 'https:') return 443;
  return 80;
}

function destroyServerFn(
  server: http.Server | http2.Http2Server | http2.Http2SecureServer | https.Server,
): () => Promise<void> {
  const connections = new Set<net.Socket>();

  server.on('connection', (conn: net.Socket) => {
    connections.add(conn);
    conn.on('close', () => connections.delete(conn));
  });

  return () =>
    new Promise(resolve => {
      for (const conn of connections) {
        conn.destroy();
      }
      server.close(() => {
        setTimeout(resolve, 10);
      });
    });
}

export { isLocalProxyRequest } from './proxyRequests';
