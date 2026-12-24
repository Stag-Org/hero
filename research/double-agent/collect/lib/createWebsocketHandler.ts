import * as http from 'http';
import WebSocket = require('ws');
import * as net from 'net';
import ResourceType from '../interfaces/ResourceType';
import extractRequestDetails from './extractRequestDetails';
import RequestContext from './RequestContext';
import IServerContext from '../interfaces/IServerContext';
import BaseServer from '../servers/BaseServer';

export default function createWebsocketHandler(
  server: BaseServer,
  detectionContext: IServerContext,
): (req: http.IncomingMessage, socket: net.Socket, head) => Promise<void> {
  // the plugins' messages are short: at most 1 MB (ws's default is 100 MB)
  const wss = new WebSocket.Server({
    clientTracking: false,
    noServer: true,
    maxPayload: 1024 * 1024,
  });

  return async function websocketHandler(
    req: http.IncomingMessage,
    socket: net.Socket,
    head,
  ): Promise<void> {
    socket.on('error', error => console.log('WS socket error', error.message));
    try {
      await handleUpgrade(req, socket, head);
    } catch (err) {
      console.log('WS upgrade error %s', String(req.url).replace(/\n|\r/g, ''), err);
      rejectUpgrade(socket, 500);
    }
  };

  async function handleUpgrade(req: http.IncomingMessage, socket: net.Socket, head): Promise<void> {
    const { sessionTracker } = detectionContext;
    let sessionId: string;
    try {
      sessionId = server.getRequestUrl(req).searchParams.get('sessionId');
    } catch {
      return rejectUpgrade(socket, 400);
    }
    const session = sessionId ? sessionTracker.getSession(sessionId) : undefined;
    if (!session) return rejectUpgrade(socket, 404);

    sessionTracker.touchSession(session.id);
    const { requestDetails, requestUrl } = await extractRequestDetails(
      server,
      req,
      session,
      ResourceType.WebsocketUpgrade,
    );
    const ctx = new RequestContext(server, req, null, requestUrl, requestDetails, session);
    const userAgentId = ctx.session.userAgentId;
    session.recordRequest(requestDetails);

    console.log(
      '%s %s: from %s (%s)',
      'WS',
      requestDetails.url,
      requestDetails.remoteAddress,
      userAgentId,
    );

    const handlerFn = server.getHandlerFn(requestUrl.pathname);

    wss.handleUpgrade(req, socket, head, ws => {
      ws.on('error', error => console.log('WS error', error.message));
      ws.on('message', async (message: WebSocket.Data) => {
        console.log(`WS: Received message ${message} on ${req.headers.host}`);
        ws.send('back at you');
      });
      if (handlerFn) {
        Promise.resolve()
          .then(() => handlerFn(ctx))
          .catch(error => {
            console.log('WS handler error %s', requestUrl.pathname, error);
            ws.terminate();
          });
      }
    });
  }
}

// Answers an upgrade request that won't become a WebSocket, and closes its connection.
function rejectUpgrade(socket: net.Socket, status: number): void {
  if (socket.writable) {
    socket.end(
      `HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    );
  } else {
    socket.destroy();
  }
}
