import { IncomingMessage, ServerResponse, STATUS_CODES } from 'http';
import * as http2 from 'http2';
import * as fs from 'fs';
import Config from '@double-agent/config/index';
import IRequestContext from '../interfaces/IRequestContext';
import extractRequestDetails from './extractRequestDetails';
import RequestContext from './RequestContext';
import IServerContext from '../interfaces/IServerContext';
import BaseServer from '../servers/BaseServer';
import { isRecognizedDomain } from './DomainUtils';

const { CrossDomain, MainDomain, SubDomain } = Config.collect.domains;

type IHttpRequestHandler = (
  req: IncomingMessage | http2.Http2ServerRequest,
  res: ServerResponse | http2.Http2ServerResponse,
) => Promise<void>;

export default function createHttpRequestHandler(
  server: BaseServer,
  serverContext: IServerContext,
): IHttpRequestHandler {
  return async function requestHandler(
    req: IncomingMessage | http2.Http2ServerRequest,
    res: ServerResponse | http2.Http2ServerResponse,
  ): Promise<void> {
    try {
      await handleRequest(server, serverContext, req, res);
    } catch (err) {
      console.log('Request error %s %s', req.method, String(req.url).replace(/\n|\r/g, ''), err);
      sendError(res, err?.status === 413 ? 413 : 500);
    }
  };
}

async function handleRequest(
  server: BaseServer,
  serverContext: IServerContext,
  req: IncomingMessage | http2.Http2ServerRequest,
  res: ServerResponse | http2.Http2ServerResponse,
): Promise<void> {
  if (req.method === 'HEAD') {
    // BrowserStack sends head requests to check if a domain is active. not part of the tests..
    console.log(
      'HEAD request inbound. Should not be getting this.',
      String(req.url).replace(/\n|\r/g, ''),
      String(req.headers).replace(/\n|\r/g, ''),
    );
    res.end();
    return;
  }

  const { sessionTracker } = serverContext;
  let requestUrl: URL;
  try {
    requestUrl = server.getRequestUrl(req);
  } catch {
    // a Host or path that doesn't make a URL
    return sendError(res, 400);
  }
  const route = server.getRoute(requestUrl.pathname);

  if (!isRecognizedDomain(requestUrl.host, [MainDomain, SubDomain, CrossDomain])) {
    // an HTTP/2 request shares its connection, and its socket can't be destroyed: close just its stream
    if (req instanceof http2.Http2ServerRequest)
      req.stream.close(http2.constants.NGHTTP2_REFUSED_STREAM);
    else req.socket.destroy();
    console.warn(
      'Invalid domain used to access site',
      String(req.url).replace(/\n|\r/g, ''),
      String(req.headers.host).replace(/\n|\r/g, ''),
    );
    return;
  }

  if (requestUrl.pathname === '/favicon.ico') {
    return sendFavicon(res);
  }
  if (route?.isAsset) {
    await route?.handlerFn({ res } as IRequestContext);
    return;
  }

  const sessionId = requestUrl.searchParams.get('sessionId');
  const session = sessionId ? sessionTracker.getSession(sessionId) : undefined;
  if (!session) {
    console.log('Missing session %s', String(req.url).replace(/\n|\r/g, ''));
    return sendError(res, 404);
  }
  sessionTracker.touchSession(sessionId);
  const { requestDetails } = await extractRequestDetails(server, req, session);
  const ctx = new RequestContext(server, req, res, requestUrl, requestDetails, session);
  const userAgentId = session.userAgentId;
  session.recordRequest(requestDetails);

  console.log(userAgentId, req.headers['user-agent']);
  console.log(
    '%s %s: from %s (%s)',
    requestDetails.method,
    requestDetails.url,
    requestDetails.remoteAddress,
    userAgentId,
  );

  if (req.method === 'OPTIONS') {
    sendPreflight(ctx);
    if (route?.preflightHandlerFn) await route?.preflightHandlerFn(ctx);
  } else if (route?.handlerFn) {
    await route?.handlerFn(ctx);
  } else {
    res.writeHead(404).end(JSON.stringify({ message: 'Not found' }));
  }
}

// Answers with the status alone. An error's message can hold characters a status line can't.
function sendError(res: ServerResponse | http2.Http2ServerResponse, status: number): void {
  try {
    if (res.headersSent) {
      // part of the answer went out already
      res.end();
      return;
    }
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: STATUS_CODES[status] }));
  } catch (error) {
    console.log('Could not answer with %s', status, error);
    if ('stream' in res) res.stream.destroy();
    else res.destroy();
  }
}

function sendPreflight(ctx: IRequestContext): void {
  // A sandboxed iframe has an opaque origin, sent as "null". Chrome only accepts the
  // preflight when the answer echoes that exact value.
  ctx.res.writeHead(204, {
    'Access-Control-Allow-Origin': ctx.req.headers.origin,
    'Access-Control-Allow-Methods': 'GET,POST',
    'Access-Control-Allow-Headers': ctx.req.headers['access-control-request-headers'] ?? '',
    'Content-Length': 0,
    Vary: 'Origin',
  });
  ctx.res.end('');
}

let favicon: Buffer;
function sendFavicon(res: ServerResponse | http2.Http2ServerResponse): void {
  favicon ??= fs.readFileSync(`${__dirname}/../public/favicon.ico`);
  res.writeHead(200, { 'Content-Type': 'image/x-icon' });
  res.end(favicon);
}
