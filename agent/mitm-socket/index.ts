import * as net from 'net';
import { nanoid } from 'nanoid';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { createIpcSocketPath } from '@stag-org/commons/lib/IpcUtils';
import IHttpSocketWrapper from '@stag-org/unblocked-specification/agent/net/IHttpSocketWrapper';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import IHttpSocketConnectOptions from '@stag-org/unblocked-specification/agent/net/IHttpSocketConnectOptions';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import { UpstreamProxyErrorCode } from '@stag-org/unblocked-specification/agent/net/UpstreamProxyErrors';
import MitmSocketSession from './lib/MitmSocketSession';
import CertificateError from './lib/CertificateError';
import certificateCoversHost from './lib/certificateCoversHost';

export { CertificateError, certificateCoversHost };

let idCounter = 0;

export default class MitmSocket
  extends TypedEventEmitter<{
    connect: void;
    dial: void;
    eof: void;
    close: void;
  }>
  implements IHttpSocketWrapper
{
  public get isWebsocket(): boolean {
    return this.connectOpts.isWebsocket === true;
  }

  public readonly socketPath: string;
  public alpn = 'http/1.1';
  public rawApplicationSettings?: Buffer;
  public alps?: {
    settings?: { id: number; value: number }[];
    acceptCh?: { domain: string; headers: string[] };
  };

  public socket?: net.Socket;
  public dnsResolvedIp?: string;
  public remoteAddress?: string;
  public localAddress?: string;
  public serverName?: string;
  /**
   * The hosts the website's certificate is valid for (DNS names and IP addresses). Undefined if the connection
   * isn't TLS, or the connect binary doesn't report them.
   */
  public certificateNames?: string[];

  public id = (idCounter += 1);

  public createTime: Date;
  public dnsLookupTime?: Date;
  public ipcConnectionTime?: Date;
  public connectTime?: Date;
  public errorTime?: Date;
  public closeTime?: Date;

  public isConnected = false;
  public isReused = false;
  public isClosing = false;
  public closedPromise = new Resolvable<Date>();
  public connectError?: string;
  public receivedEOF = false;
  private relayFailed = false;

  protected logger: IBoundLog;

  private server: net.Server;
  private connectPromise?: Resolvable<void>;
  private listening = new Resolvable<void>();
  private socketReadyPromise = new Resolvable<void>();
  private events = new EventSubscriber();
  private readonly callStack: string;
  private closeAfterConnectErrorTimeout?: NodeJS.Timeout;

  constructor(
    readonly sessionId: string,
    logger: IBoundLog,
    readonly connectOpts: IHttpSocketConnectOptions,
  ) {
    super();
    this.callStack = new Error().stack?.replace('Error:', '').trim() ?? '';
    this.serverName = connectOpts.servername;
    this.logger = logger.createChild(module);
    this.connectOpts.isSsl ??= true;

    this.socketPath = createIpcSocketPath(`agent-${nanoid()}`);

    // start listening
    this.server = new net.Server().unref();
    this.events.on(this.server, 'connection', this.onConnected.bind(this));
    this.events.once(this.server, 'listening', () => this.listening.resolve());
    this.events.on(this.server, 'error', error => {
      if (this.isClosing) return;
      this.logger.warn('IpcSocketServerError', { error });
      this.listening.reject(error, true);
      this.connectPromise?.reject(error, true);
      this.close();
    });
    try {
      this.server.listen(this.socketPath);
    } catch (error) {
      this.listening.reject(error as Error, true);
      this.close();
    }

    this.createTime = new Date();
    this.close = this.close.bind(this);
    this.onSocketEnded = this.onSocketEnded.bind(this);
  }

  public isReusable(): boolean {
    if (this.relayFailed || !this.socket || this.isClosing || !this.isConnected) return false;
    return this.socket.writable && !this.socket.destroyed;
  }

  public setProxyUrl(url: string): void {
    this.connectOpts.proxyUrl = url;
  }

  /**
   * Whether this connection's certificate is valid for `hostname`. Undefined when the certificate names are unknown.
   */
  public isCertificateValidFor(hostname: string): boolean | undefined {
    if (!this.certificateNames) return undefined;
    return certificateCoversHost(this.certificateNames, hostname);
  }

  public isHttp2(): boolean {
    return this.alpn === 'h2';
  }

  public close(): void {
    if (this.isClosing) return;

    const parentLogId = this.logger.info(`MitmSocket.Closing`);
    this.isClosing = true;
    clearTimeout(this.closeAfterConnectErrorTimeout);
    this.closeTime = new Date();
    const error = buildConnectError(
      this.connectError ?? `Failed to connect to ${this.serverName}`,
      this.callStack,
      this.serverName,
    );
    this.listening.reject(error, true);
    this.connectPromise?.reject(error, true);
    this.socketReadyPromise.reject(error, true);
    this.emit('close');
    this.cleanupSocket();
    this.closedPromise.resolve(this.closeTime);
    this.events.close('error');
    this.removeAllListeners();
    this.logger.stats(`MitmSocket.Closed`, {
      parentLogId,
    });
  }

  /**
   * The connect process reports why a connect failed (eg, a certificate that failed verification) on its own
   * channel. That report can arrive after it has closed this socket, so wait for it briefly before closing.
   */
  public onSocketEnded(): void {
    if (this.isClosing) return;
    const isConnectPending = this.connectPromise && !this.connectPromise.isResolved;
    if (isConnectPending && !this.connectError) {
      this.closeAfterConnectErrorTimeout ??= setTimeout(this.close, 1e3).unref();
      return;
    }
    this.close();
  }

  public onConnected(socket: net.Socket): void {
    if (this.isClosing) {
      socket.destroy();
      return;
    }
    this.ipcConnectionTime = new Date();
    this.socket = socket;
    this.events.on(socket, 'error', error => {
      this.logger.warn('MitmSocket.SocketError', {
        sessionId: this.sessionId,
        error,
        socketPath: this.socketPath,
        host: this.connectOpts?.host,
      });
      if ((error as any)?.code === 'ENOENT') {
        this.errorTime = new Date();
        this.close();
      }
      this.isConnected = false;
    });
    this.events.on(socket, 'end', this.onSocketEnded);
    this.events.once(socket, 'close', this.onSocketEnded);
    this.socketReadyPromise.resolve();
  }

  public async connect(session: MitmSocketSession, connectTimeoutMillis = 30e3): Promise<void> {
    if (!session || session.isClosing) {
      this.close();
      throw new CanceledPromiseError('Socket session closed before connecting');
    }
    // minimum of 1 second
    if (connectTimeoutMillis < 1e3) connectTimeoutMillis = 1e3;

    this.connectPromise = new Resolvable<void>();
    const timeout = new Resolvable<void>(
      connectTimeoutMillis,
      `Timeout connecting to ${this.serverName ?? 'host'} at ${this.connectOpts.host}:${this.connectOpts.port}`,
    );
    try {
      await Promise.race([
        timeout.promise,
        Promise.all([
          this.listening.promise.then(() => {
            if (this.isClosing || session.isClosing)
              throw new CanceledPromiseError('Socket closed before connecting');
            return session.requestSocket(this);
          }),
          this.connectPromise.promise,
          this.socketReadyPromise.promise,
        ]),
      ]);
      if (this.isClosing || !this.socket || this.socket.destroyed)
        throw buildConnectError(
          this.connectError ?? 'Socket closed during connect',
          this.callStack,
          this.serverName,
        );
      this.isConnected = true;
      this.emit('connect');
    } catch (error) {
      this.close();
      throw error;
    } finally {
      timeout.resolve();
    }
  }

  public onMessage(message: any): void {
    const status = message?.status;
    if (status === 'connected') {
      if (this.isClosing) return;
      this.connectTime = new Date();
      if (message.alpn) this.alpn = message.alpn;
      if (message.rawApplicationSettings) {
        // settings are http2 frames
        this.rawApplicationSettings = Buffer.from(message.rawApplicationSettings, 'base64');
        const acceptChFrame = message.alps?.AcceptChPayload
          ? Buffer.from(message.alps.AcceptChPayload, 'base64')
          : null;

        this.alps = {
          acceptCh: acceptChFrame ? readAcceptChEntry(acceptChFrame) : undefined,
          settings: message.alps?.Settings?.map((x: { id: number; Val: number }) => {
            return {
              id: x.id,
              value: x.Val,
            };
          }),
        };
      }
      this.remoteAddress = message.remoteAddress;
      this.localAddress = message.localAddress;
      if (Array.isArray(message.certificateNames)) this.certificateNames = message.certificateNames;
      this.connectPromise?.resolve();
    } else if (status === 'error') {
      const step = message['error-step'];
      if (this.connectTime && (step === 'readErr' || step === 'writeErr')) {
        // Error and closing travel on a separate pipe. Bytes already handed
        // to the data socket still belong to the caller, even while paused.
        this.errorTime = new Date();
        this.relayFailed = true;
        this.logger.info('MitmSocket.relayError', { step, host: this.connectOpts.host });
        return;
      }
      this.onError(message.error);
    } else if (status === 'eof') {
      this.receivedEOF = true;
      setImmediate(() => {
        if (this.isClosing) return;
        this.emit('eof');
      });
    } else if (status === 'closing') {
      // A control message can overtake buffered response bytes. Let the data
      // socket deliver its own end before destroying it.
      if ((this.receivedEOF || this.relayFailed) && !this.socket?.destroyed) return;
      setImmediate(this.close.bind(this));
    }
  }

  public onExit(): void {
    if (!this.connectPromise?.isResolved || !this.socketReadyPromise.isResolved)
      this.connectError ??= 'Socket process exited during connect';
    this.triggerConnectErrorIfNeeded();
    this.close();
  }

  private triggerConnectErrorIfNeeded(): void {
    if (this.connectPromise?.isResolved) return;
    this.connectPromise?.reject(
      buildConnectError(
        this.connectError ?? `Socket process exited during connect`,
        this.callStack,
        this.serverName,
      ),
    );
  }

  private onError(message: string): void {
    this.errorTime = new Date();
    // The IPC error is authoritative regardless of platform-specific wording.
    // Strip only a wrapper prefix. Upstream response text can itself contain "Error:".
    this.connectError ??= message.trim().replace(/^Error:\s*/, '');
    this.logger.info('MitmSocket.error', { message, host: this.connectOpts.host });
    this.triggerConnectErrorIfNeeded();
    this.close();
  }

  private cleanupSocket(): void {
    if (this.socket) {
      this.socket.unref();
      this.socket.destroy();
    }
    this.server.unref().close();
    this.server.removeAllListeners();
    this.isConnected = false;
    delete this.socket;
  }
}

class Socks5ProxyConnectError extends Error {
  override name = 'Socks5ProxyConnectError';
  readonly code = UpstreamProxyErrorCode.Connect;
}
class HttpProxyConnectError extends Error {
  override name = 'HttpProxyConnectError';
  readonly code = UpstreamProxyErrorCode.Connect;
  // the status the proxy answered the CONNECT request with, when it answered (eg, 407 or 502)
  proxyStatusCode?: number;
}
class SocketConnectError extends Error {
  override name = 'SocketConnectError';
}

/**
 * Reads the first entry of an ACCEPT_CH frame: a 2-byte origin length, the origin, a 2-byte value length and the
 * value. Returns undefined if the frame is too short to hold the entry.
 */
function readAcceptChEntry(frame: Buffer): { domain: string; headers: string[] } | undefined {
  if (frame.length < 2) return undefined;
  const valueLengthOffset = 2 + frame.readUint16BE(0);
  if (frame.length < valueLengthOffset + 2) return undefined;
  const valueOffset = valueLengthOffset + 2;
  const valueEnd = valueOffset + frame.readUint16BE(valueLengthOffset);
  if (frame.length < valueEnd) return undefined;
  const value = frame.subarray(valueOffset, valueEnd).toString('utf8');
  return {
    domain: frame.subarray(2, valueLengthOffset).toString('utf8'),
    headers: value
      .split(',')
      .map(x => x.trim())
      .filter(Boolean),
  };
}

function buildConnectError(connectError: string, callStack: string, host?: string): Error {
  let error: Error;
  connectError ??= 'Error connecting to host';
  if (CertificateError.isVerificationError(connectError) && !connectError.includes('PROXY_ERR')) {
    error = CertificateError.fromVerificationError(connectError, host);
  } else if (connectError.includes('SOCKS5_PROXY_ERR')) {
    error = new Socks5ProxyConnectError(
      connectError.replace('SOCKS5_PROXY_ERR', 'Socks5 Proxy Connect Error').trim(),
    );
  } else if (connectError.includes('HTTP_PROXY_ERR')) {
    const proxyError = new HttpProxyConnectError(
      connectError.replace('HTTP_PROXY_ERR', 'Http Proxy Connect Error').trim(),
    );
    const statusMatch = connectError.match(/HTTP_PROXY_ERR connection refused \((\d{3})\)/);
    if (statusMatch) proxyError.proxyStatusCode = Number(statusMatch[1]);
    error = proxyError;
  } else {
    error = new SocketConnectError(connectError.trim());
  }

  error.stack += `\n${'------DIAL'.padEnd(50, '-')}\n    `;
  error.stack += callStack;
  return error;
}
