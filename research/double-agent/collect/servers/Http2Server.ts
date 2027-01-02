import * as http2 from 'http2';
import type { Duplex } from 'stream';
import type { TLSSocket } from 'tls';
import Certs from './Certs';
import createHttpRequestHandler from '../lib/createHttpRequestHandler';
import createWebsocketHandler from '../lib/createWebsocketHandler';
import IServerContext from '../interfaces/IServerContext';
import BaseServer from './BaseServer';
import { IRoutesByPath } from '../lib/Plugin';
import Http2FrameTap from './Http2FrameTap';

export interface IHttp2SessionActivity {
  type: string;
  data?: any;
}

// A connection, with what happened on it
export interface IHttp2Connection {
  session: http2.ServerHttp2Session;
  id: string;
  activity: IHttp2SessionActivity[];
  // the collect sessions it carried requests for
  sessionIds: Set<string>;
  isClosed?: boolean;
}

// A browser's connection records a few dozen entries: one records at most this many
const maxActivityPerConnection = 1000;
const maxSessionIdsPerConnection = 50;
// closed connections kept for open sessions, at most
const maxClosedConnections = 1000;

export default class Http2Server extends BaseServer {
  public sessions: IHttp2Connection[] = [];

  private http2Server: http2.Http2SecureServer;
  private connectingFrameTap: Http2FrameTap | null = null;
  private sessionTracker: IServerContext['sessionTracker'];

  constructor(port: number, routesByPath: IRoutesByPath) {
    super('http2', port, routesByPath);
  }

  public override async start(context: IServerContext): Promise<this> {
    await super.start(context);
    this.sessionTracker = context.sessionTracker;
    const httpRequestHandler = createHttpRequestHandler(this, context);
    const websocketHandler = createWebsocketHandler(this, context);
    const options = <http2.SecureServerOptions>{
      ...Certs(),
      allowHTTP1: true, // allow http1 for older browsers
    };

    {
      const server = http2.createSecureServer(options, httpRequestHandler);
      this.tapHttp2Connections(server);
      server.on('upgrade', websocketHandler);
      server.on('checkContinue', (request, response) => {
        // an HTTP/1.1 request (allowHTTP1) has no stream or session
        const session = this.sessions.find(x => x.session === request.stream?.session);
        if (session && session.activity.length < maxActivityPerConnection) {
          session.activity.push({
            type: 'checkContinue',
            data: {
              remoteWindowSize: session.session?.state?.remoteWindowSize,
              headers: request.headers,
            },
          });
        }
        response.writeContinue();
        // with a checkContinue listener, the server doesn't emit 'request': answer it here
        void httpRequestHandler(request, response);
      });
      server.on('session', session => {
        const frameTap = this.connectingFrameTap;
        this.connectingFrameTap = null;
        if (frameTap) exposeSocketDetails(session, frameTap.socket);

        const sessionActivity: IHttp2Connection = {
          session,
          id: `${session.socket.remoteAddress}:${session.socket.remotePort}`,
          activity: [],
          sessionIds: new Set(),
        };
        const activity = {
          push(entry: IHttp2SessionActivity): void {
            if (sessionActivity.activity.length < maxActivityPerConnection) {
              sessionActivity.activity.push(entry);
            }
          },
        };
        let hasRecordedOpeningFrames = false;
        session.on('connect', () => {
          activity.push({
            type: 'connect',
            data: {
              remoteWindowSize: session.state?.remoteWindowSize,
            },
          });
        });

        this.sessions.push(sessionActivity);
        session.on('ping', bytes => {
          activity.push({
            type: 'ping',
            data: bytes.toString('utf8'),
          });
        });
        session.on('close', () => {
          activity.push({
            type: 'close',
            data: {
              remoteWindowSize: session.state?.remoteWindowSize,
            },
          });
          sessionActivity.isClosed = true;
          this.removeClosedConnections();
        });
        session.on('frameError', (frameType: number, errorCode: number, streamID: number) => {
          activity.push({
            type: 'frameError',
            data: {
              frameType,
              errorCode,
              streamID,
              remoteWindowSize: session.state?.remoteWindowSize,
            },
          });
        });
        session.on('remoteSettings', remoteSettings => {
          const settings: any = {};
          for (const [key, value] of Object.entries(http2.getDefaultSettings())) {
            // aliased property
            if (key === 'maxHeaderSize') continue;
            if (remoteSettings[key] !== value) {
              settings[key] = remoteSettings[key];
            }
          }
          activity.push({
            type: 'remoteSettings',
            data: {
              settings,
              remoteWindowSize: session.state?.remoteWindowSize,
            },
          });
        });
        session.on('localSettings', settings => {
          activity.push({
            type: 'localSettings',
            data: {
              settings,
              remoteWindowSize: session.state?.remoteWindowSize,
            },
          });
        });
        session.on('goaway', (errorCode: number, lastStreamID: number, opaqueData: Buffer) => {
          activity.push({
            type: 'goaway',
            data: {
              errorCode,
              lastStreamID,
              opaqueData,
              remoteWindowSize: session.state?.remoteWindowSize,
            },
          });
        });
        session.on('stream', (stream, headers, flags, rawHeaders: string[]) => {
          if (frameTap && !hasRecordedOpeningFrames) {
            hasRecordedOpeningFrames = true;
            // the tap keeps adding to this list until the client acknowledges the server's SETTINGS
            activity.push({ type: 'openingFrames', data: frameTap.openingFrames });
            activity.push({ type: 'priorityFrames', data: frameTap.priorityFrames });
            // the opening SETTINGS and WINDOW_UPDATE come before the first HEADERS frame
            if (frameTap.settings)
              activity.push({ type: 'settingsFrame', data: frameTap.settings });
            if (frameTap.connectionWindowIncrement !== undefined) {
              activity.push({
                type: 'connectionWindowUpdate',
                data: frameTap.connectionWindowIncrement,
              });
            }
          }
          this.addSessionId(sessionActivity, headers[':path']);
          const headersFrame = frameTap?.getHeadersFrame(stream.id);
          activity.push({
            type: 'stream',
            data: {
              id: stream.id,
              authority: headers[':authority'],
              method: headers[':method'],
              scheme: headers[':scheme'],
              path: headers[':path'],
              // the pseudo-headers in the order sent, eg [':method', ':authority', ':scheme', ':path']
              pseudoHeaderOrder: rawHeaders
                ?.filter((x, i) => i % 2 === 0 && x.startsWith(':'))
                .map(x => x.toLowerCase()),
              flags,
              // Node reports 16 for every stream since 22.23/24.2 (DEP0194). Kept as it was so
              // older profiles still compare; the real values are in priority.
              weight: stream.state.weight,
              priority: headersFrame?.priority,
              hpackOutboundSize: session.state.deflateDynamicTableSize,
              hpackInboundSize: session.state.inflateDynamicTableSize,
              remoteWindowSize: session.state.remoteWindowSize,
            },
          });
          stream.on('close', () => {
            activity.push({
              type: 'streamClosed',
              data: { code: stream.rstCode, remoteWindowSize: session.state?.remoteWindowSize },
            });
          });
          stream.on('trailers', (trailers, trailerFlags) => {
            activity.push({
              type: 'trailers',
              data: {
                trailers,
                flags: trailerFlags,
                remoteWindowSize: session.state?.remoteWindowSize,
              },
            });
          });
        });
      });
      await this.listen(server);
      this.http2Server = server;
    }

    return this;
  }

  public async stop(): Promise<any> {
    this.sessions.forEach(x => x.session.close());
    this.http2Server.close();
    console.log(`HTTPS Server closed (port: ${this.port}`);
  }

  // Notes which collect session a request on this connection was for.
  private addSessionId(connection: IHttp2Connection, path: string | undefined): void {
    if (!path || connection.sessionIds.size >= maxSessionIdsPerConnection) return;
    const sessionId = new URLSearchParams(path.split('?')[1] ?? '').get('sessionId');
    if (sessionId && this.sessionTracker?.getSession(sessionId))
      connection.sessionIds.add(sessionId);
  }

  // A closed connection stays while a session it carried requests for is open, as the http2-session plugin saves it
  // with that session's profile. The others go, and the oldest beyond maxClosedConnections.
  private removeClosedConnections(): void {
    let closedCount = 0;
    const kept: IHttp2Connection[] = [];
    for (let i = this.sessions.length - 1; i >= 0; i -= 1) {
      const connection = this.sessions[i];
      if (connection.isClosed) {
        const isForOpenSession = [...connection.sessionIds].some(id =>
          this.sessionTracker?.getSession(id),
        );
        if (!isForOpenSession || closedCount >= maxClosedConnections) continue;
        closedCount += 1;
      }
      kept.push(connection);
    }
    this.sessions = kept.reverse();
  }

  // Hand Node's http2 session a pass-through stream that records the client's frames. HTTP/1.1
  // connections keep the plain TLS socket.
  private tapHttp2Connections(server: http2.Http2SecureServer): void {
    const listeners = server.listeners('secureConnection') as ((socket: Duplex) => void)[];
    server.removeAllListeners('secureConnection');
    server.on('secureConnection', (socket: TLSSocket) => {
      if (socket.alpnProtocol !== 'h2') {
        for (const listener of listeners) listener.call(server, socket);
        return;
      }
      const frameTap = new Http2FrameTap(socket);
      // Node creates the session (and emits 'session') synchronously from this listener
      this.connectingFrameTap = frameTap;
      try {
        for (const listener of listeners) listener.call(server, frameTap);
      } finally {
        this.connectingFrameTap = null;
      }
    });
  }
}

// Node wraps a non-native stream in a JSStreamSocket, which knows no peer address, TLS state or
// ALPN protocol. Request handlers read these (eg, extractRequestDetails uses remoteAddress/Port).
function exposeSocketDetails(session: http2.ServerHttp2Session, tlsSocket: TLSSocket): void {
  const socket = session.socket as any;
  socket._peername = {
    address: tlsSocket.remoteAddress,
    family: tlsSocket.remoteFamily,
    port: tlsSocket.remotePort,
  };
  socket._sockname = { address: tlsSocket.localAddress, port: tlsSocket.localPort };
  socket.encrypted = true;
  socket.alpnProtocol = tlsSocket.alpnProtocol;
  socket.servername = (tlsSocket as any).servername;
  // the session read this from the JSStreamSocket when it was created; originSet is undefined without it
  Object.defineProperty(session, 'encrypted', { value: true });
}
