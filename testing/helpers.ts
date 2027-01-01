import * as Fs from 'fs';
import * as Path from 'path';
import * as Url from 'url';
import { URL } from 'url';
import * as querystring from 'querystring';
import * as http from 'http';
import { RequestListener, Server } from 'http';
import * as https from 'https';
import { createPromise } from '@stag-org/commons/lib/utils';
import Koa from 'koa';
import KoaRouter from '@koa/router';
import KoaMulter from '@koa/multer';
import * as net from 'net';
import * as tls from 'tls';
import * as http2 from 'http2';
import * as stream from 'stream';
import Core, { Session, Tab } from '@stag-org/hero-core';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import type IDomStateResult from '@stag-org/hero-interfaces/IDomStateResult';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import { IJsPath } from '@stag-org/js-path';
import FrameEnvironment from '@stag-org/hero-core/lib/FrameEnvironment';
import Logger from '@stag-org/commons/lib/Logger';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { getComputedVisibilityFnName } from '@stag-org/unblocked-specification/agent/browser/IJsPathFunctions';
import { Helpers } from './index';

const { log } = Logger(module) as { log: IBoundLog };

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
    onPost?: (body: string) => void;
    addToResponse?: (response: http.ServerResponse) => void;
    onlyCloseOnFinal?: boolean;
  } = {},
): Promise<ITestHttpServer<http.Server>> {
  const { onRequest, onPost, addToResponse } = params;
  const server = http.createServer();
  const destroyServer = destroyServerFn(server);
  server.on('request', async (request, response) => {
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

export async function runHttp2Server(
  handler: (request: http2.Http2ServerRequest, response: http2.Http2ServerResponse) => void,
): Promise<ITestHttpServer<http2.Http2SecureServer>> {
  const h2ServerStarted = createPromise();
  const sessions = new Set<http2.ServerHttp2Session>();
  const server = http2.createSecureServer(sslCerts(), handler).listen(0, () => {
    h2ServerStarted.resolve();
  });
  bindSslListeners(server);
  server.on('session', session => {
    sessions.add(session);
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
      return new Promise(resolve => {
        server.close(() => setTimeout(resolve, 10));
      });
    },
    baseUrl,
    url: `${baseUrl}/`,
    port,
    server,
  };
  needsClosing.push(httpServer);
  return httpServer;
}

let domListenerId = 1;
export async function waitForElement(jsPath: IJsPath, frame: FrameEnvironment): Promise<void> {
  if (frame.tab.isClosing) throw new Error('Tab closed before waiting for element');
  const listener = frame.tab.addDomStateListener(`${(domListenerId += 1)}`, {
    url: undefined,
    name: undefined,
    callsite: `callsite:${domListenerId}`,
    commands: {
      visibility: [
        frame.id,
        'FrameEnvironment.execJsPath',
        [[...jsPath, [getComputedVisibilityFnName]]],
      ],
    },
  });
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      listener.stop({
        didMatch: false,
        error: new Error('Timeout waiting for element: ' + JSON.stringify(jsPath)),
      });
    }, 30e3);
    const onUpdated = ({ visibility }: IDomStateResult): void => {
      if (visibility?.value?.nodeExists) listener.stop({ didMatch: true });
    };
    // stop also runs when the tab closes, before the timeout or a match.
    listener.once('resolved', ({ didMatch, error }) => {
      clearTimeout(timeout);
      listener.off('updated', onUpdated);
      if (didMatch) resolve();
      else reject(error ?? new Error('Element wait stopped before a match'));
    });
    listener.on('updated', onUpdated);
  });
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

export function afterEach(): Promise<void> {
  return closeAll(false);
}

export async function afterAll(): Promise<void> {
  try {
    await closeAll(true);
  } finally {
    await Core.shutdown();
  }
}

async function closeAll(isFinal = false): Promise<void> {
  const closeList = needsClosing.splice(0);
  const errors: unknown[] = [];
  await Promise.all(
    closeList.map(async toClose => {
      if (toClose.onlyCloseOnFinal && !isFinal) {
        needsClosing.push(toClose);
        return;
      }
      try {
        await toClose.close();
      } catch (err) {
        if (err instanceof CanceledPromiseError) return;
        if (!isFinal) needsClosing.push({ close: () => toClose.close(), onlyCloseOnFinal: true });
        errors.push(err);
      }
    }),
  );
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, 'Multiple fixtures failed to close');
}

function bindSslListeners(server: tls.Server): void {
  if (process.env.SSLKEYLOGFILE) {
    const logFile = Fs.createWriteStream(process.env.SSLKEYLOGFILE, { flags: 'a' });
    server.on('keylog', line => logFile.write(line));
  }
}

// shared with the agent's test helpers, which the browser emulator's tests use
// a module of its own: the agent's test helpers load Chrome's package
export { isLocalProxyRequest } from '@stag-org/unblocked-agent-testing/proxyRequests';

export function onClose(closeFn: (() => Promise<any>) | (() => any), onlyCloseOnFinal = false) {
  needsClosing.push({ close: closeFn, onlyCloseOnFinal });
}

let core: Core;
export async function createSession(
  options?: ISessionCreateOptions,
): Promise<{ session: Session; tab: Tab }> {
  core ??= await Core.start();
  const connection = core.addConnection();
  Helpers.onClose(() => connection.disconnect());
  const meta = await connection.createSession(options);
  const tab = Session.getTab(meta);
  if (!tab) throw new Error(`Tab ${meta.tabId} was not found after creating the session.`);
  Helpers.needsClosing.push(tab.session);

  return { tab, session: tab.session };
}

function extractPort(url: URL) {
  if (url.port) return url.port;
  if (url.protocol === 'https:') return 443;
  return 80;
}

function destroyServerFn(
  server: http.Server | http2.Http2Server | https.Server,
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
