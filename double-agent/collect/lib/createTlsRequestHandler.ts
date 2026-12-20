import { STATUS_CODES } from 'http';
import Config from '@double-agent/config/index';
import ServerResponse from '@double-agent/tls-server/lib/ServerResponse';
import IncomingMessage from '@double-agent/tls-server/lib/IncomingMessage';
import IServerContext from '../interfaces/IServerContext';
import extractRequestDetails from './extractRequestDetails';
import RequestContext from './RequestContext';
import BaseServer from '../servers/BaseServer';
import { isRecognizedDomain } from './DomainUtils';

const { TlsDomain } = Config.collect.domains;

export default function createTlsRequestHandler(
  server: BaseServer,
  serverContext: IServerContext,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async function requestHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      await handleRequest(server, serverContext, req, res);
    } catch (err) {
      console.log('TLS request error %s', String(req.url).replace(/\n|\r/g, ''), err);
      sendError(res, 500);
    }
  };
}

async function handleRequest(
  server: BaseServer,
  serverContext: IServerContext,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const { sessionTracker } = serverContext;

  if (!isRecognizedDomain(req.headers.host ?? '', [TlsDomain])) {
    console.warn(
      'Invalid domain used to access site',
      String(req.url).replace(/\n|\r/g, ''),
      String(req.headers.host).replace(/\n|\r/g, ''),
    );
    // the request is a copy sent by the tls-server child, which closes the connection once answered
    return sendError(res, 421);
  }

  let requestUrl: URL;
  try {
    requestUrl = server.getRequestUrl(req as any);
  } catch {
    return sendError(res, 400);
  }
  const sessionId = requestUrl.searchParams.get('sessionId');
  const session = sessionId ? sessionTracker.getSession(sessionId) : undefined;
  if (!session) return sendError(res, 404);

  sessionTracker.touchSession(session.id);
  const { requestDetails } = await extractRequestDetails(server, req as any, session);
  const ctx = new RequestContext(
    server,
    req as any,
    res as any,
    requestUrl,
    requestDetails,
    session,
  );
  const handler = server.getHandlerFn(requestUrl.pathname);
  session.recordRequest(requestDetails);

  if (handler) {
    await handler(ctx);
  } else {
    res.writeHead(404).end(JSON.stringify({ message: 'Not found' }));
  }
}

function sendError(res: ServerResponse, status: number): void {
  if (res.finished) return;
  res
    .writeHead(status, { 'content-type': 'application/json' })
    .end(JSON.stringify({ message: STATUS_CODES[status] }));
}
