import Log from '@stag-org/commons/lib/Logger';
import { WsTransportToClient } from '@stag-org/net';
import { timingSafeEqual, createHash } from 'crypto';
import * as http from 'http';
import { AddressInfo } from 'net';
import WebSocket = require('ws');
import type HeroCore from '../index';

const { log } = Log(module);

export interface ICoreServerOptions {
  /**
   * The secret every client must send to connect, as `Authorization: Bearer <secret>`
   * (the Hero client sends it when given `connectionToCore: { host, authToken }`). At least 16 characters without whitespace.
   */
  authToken: string;
  /** Port to listen on. Default 0 (any free port). */
  port?: number;
  /** Address to listen on. Default `127.0.0.1`, so only this machine can connect. */
  host?: string;
  /**
   * Browser origins allowed to connect. A connection that sends an `Origin` header (every browser does) is refused
   * unless its origin is listed. Node clients send no origin.
   */
  allowedOrigins?: string[];
  /** Largest message a client may send, in bytes. Default 16 MB. */
  maxPayloadBytes?: number;
}

/**
 * Serves a HeroCore over WebSockets to clients on other processes or machines. It refuses connections without the
 * shared secret, connections from web pages not in allowedOrigins, and messages larger than maxPayloadBytes.
 */
export default class CoreServer {
  public static minAuthTokenLength = 16;

  /** null until the server listens */
  public get address(): string | null {
    const address = this.httpServer.address() as AddressInfo | null;
    if (!address) return null;
    const host = address.family === 'IPv6' ? `[${address.address}]` : address.address;
    return `${host}:${address.port}`;
  }

  private readonly connections = new Set<ReturnType<HeroCore['addConnection']>>();
  private readonly httpServer: http.Server;
  private readonly wsServer: WebSocket.Server;
  private readonly authTokenHash: Buffer;
  private readonly allowedOrigins: Set<string>;

  constructor(
    readonly core: HeroCore,
    private readonly options: ICoreServerOptions,
  ) {
    if (
      typeof options?.authToken !== 'string' ||
      options.authToken.length < CoreServer.minAuthTokenLength
    ) {
      throw new Error(
        `A CoreServer needs an authToken of at least ${CoreServer.minAuthTokenLength} characters. Clients must send it to connect.`,
      );
    }
    if (/\s/.test(options.authToken))
      throw new Error('A CoreServer authToken cannot contain whitespace.');
    this.authTokenHash = hash(options.authToken);
    this.allowedOrigins = new Set(options.allowedOrigins ?? []);
    this.httpServer = http.createServer((req, res) => {
      res.writeHead(426, { 'content-type': 'text/plain' });
      res.end('Hero Core accepts WebSocket connections only.');
    });
    this.wsServer = new WebSocket.Server({
      server: this.httpServer,
      maxPayload: options.maxPayloadBytes ?? 16 * 1024 * 1024,
      verifyClient: (info, callback) => {
        const refusal = this.getRefusal(info.req);
        if (refusal) {
          log.warn('CoreServer.RefusedConnection', {
            reason: refusal.reason,
            remoteAddress: info.req.socket.remoteAddress,
            sessionId: null,
          });
          callback(false, refusal.status, refusal.reason);
          return;
        }
        callback(true);
      },
    });
    // ws also forwards errors from the underlying HTTP server.
    this.wsServer.on('error', error =>
      log.warn('CoreServer.ServerError', { error, sessionId: null }),
    );
    this.wsServer.on('connection', this.onConnection.bind(this));
  }

  public async listen(): Promise<string> {
    await new Promise<void>((resolve, reject) => {
      this.httpServer.once('error', reject);
      this.httpServer.listen(this.options.port ?? 0, this.options.host ?? '127.0.0.1', () => {
        this.httpServer.off('error', reject);
        resolve();
      });
    });
    // listening, so the server has an address
    return this.address!;
  }

  public async close(): Promise<void> {
    const draining = [...this.connections];
    for (const client of this.wsServer.clients) client.terminate();
    await new Promise<void>(resolve => this.wsServer.close(() => resolve()));
    await Promise.all(draining.map(connection => connection.disconnect()));
    await new Promise<void>(resolve => {
      this.httpServer.close(() => resolve());
      this.httpServer.closeAllConnections();
    });
  }

  private getRefusal(req: http.IncomingMessage): { status: number; reason: string } | null {
    const origin = req.headers.origin;
    if (origin && !this.allowedOrigins.has(origin)) {
      return { status: 403, reason: 'Origin not allowed' };
    }
    const authorization = req.headers.authorization ?? '';
    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token || !timingSafeEqual(hash(token), this.authTokenHash)) {
      return { status: 401, reason: 'Missing or invalid authToken' };
    }
    return null;
  }

  private onConnection(webSocket: WebSocket, req: http.IncomingMessage): void {
    const transport = new WsTransportToClient(webSocket, req);
    const connection = this.core.addConnection(transport);
    this.connections.add(connection);
    connection.once('disconnected', () => this.connections.delete(connection));
  }
}

function hash(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
