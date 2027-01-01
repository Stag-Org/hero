import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import * as http2 from 'http2';
import { ClientHttp2Session, Http2ServerRequest } from 'http2';
import * as https from 'https';
import * as http from 'http';
import { isIP } from 'net';
import MitmSocketSession from '@stag-org/unblocked-agent-mitm-socket/lib/MitmSocketSession';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import ITcpSettings from '@stag-org/unblocked-specification/agent/net/ITcpSettings';
import ITlsSettings from '@stag-org/unblocked-specification/agent/net/ITlsSettings';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IHttp2ConnectSettings from '@stag-org/unblocked-specification/agent/net/IHttp2ConnectSettings';
import IHttpSocketConnectOptions from '@stag-org/unblocked-specification/agent/net/IHttpSocketConnectOptions';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import MitmRequestContext from './MitmRequestContext';
import RequestSession from '../handlers/RequestSession';
import { requestPath } from './Utils';
import HeadersHandler from '../handlers/HeadersHandler';
import ResourceState from '../interfaces/ResourceState';
import SocketPool from './SocketPool';
import Http2PushPromiseHandler from '../handlers/Http2PushPromiseHandler';
import Http2SessionBinding from './Http2SessionBinding';
import env from '../env';

export default class MitmRequestAgent {
  public static defaultMaxConnectionsPerOrigin = 6;
  public socketSession: MitmSocketSession;
  private readonly session: RequestSession;
  private isClosed = false;
  private readonly pushParents = new WeakMap<ClientHttp2Session, Set<IMitmRequestContext>>();
  private readonly maxConnectionsPerOrigin: number;
  private readonly events = new EventSubscriber();
  private readonly socketPoolByOrigin = new Map<string, SocketPool>();
  private readonly socketPoolByResolvedHost = new Map<string, SocketPool>();
  private logger: IBoundLog;
  private readonly rejectUnauthorized: boolean;

  constructor(session: RequestSession) {
    this.session = session;

    this.logger = session.logger.createChild(module);
    const tcpSettings: ITcpSettings = {};
    const tlsSettings: ITlsSettings = {};
    for (const hook of session.hooks) hook.onTcpConfiguration?.(tcpSettings);
    for (const hook of session.hooks) hook.onTlsConfiguration?.(tlsSettings);

    this.rejectUnauthorized = shouldVerifyCertificates(session);
    if (!this.rejectUnauthorized) {
      this.logger.warn('MitmRequestAgent.CertificateVerificationDisabled', {
        message:
          'Website certificates are not verified in this session. Invalid, expired and self-signed certificates will be accepted.',
        allowInsecureCertificates: session.allowInsecureCertificates,
        ULX_MITM_ALLOW_INSECURE: env.allowInsecure,
      });
    }

    this.socketSession = new MitmSocketSession(session.logger, {
      rejectUnauthorized: this.rejectUnauthorized,
      clientHelloId: tlsSettings?.tlsClientHelloId,
      tcpTtl: tcpSettings?.tcpTtl,
      tcpWindowSize: tcpSettings?.tcpWindowSize,
      debug: env.isDebug,
      userAgent: tlsSettings.proxyUseragent,
    });
    this.maxConnectionsPerOrigin =
      tlsSettings?.socketsPerOrigin ?? MitmRequestAgent.defaultMaxConnectionsPerOrigin;
  }

  public async request(
    ctx: IMitmRequestContext,
  ): Promise<http2.ClientHttp2Stream | http.ClientRequest> {
    const url = ctx.url;

    const requestSettings: https.RequestOptions = {
      method: ctx.method,
      path: requestPath(url),
      host: url.hostname,
      port: url.port || (ctx.isSSL ? 443 : 80),
      headers: ctx.requestHeaders,
      rejectUnauthorized: this.rejectUnauthorized,
      // @ts-ignore
      insecureHTTPParser: true, // if we don't include this setting, invalid characters in http requests will blow up responses
    };

    await this.assignSocket(ctx, requestSettings as any);

    this.checkActive(ctx);
    ctx.cacheHandler?.onRequest();

    ctx.setState(ResourceState.BeforeSendRequest);

    if (ctx.isServerHttp2) {
      // NOTE: must come after connect to know if http2
      for (const hook of this.session.hooks) {
        await hook.beforeHttpRequest?.(ctx);
      }
      HeadersHandler.prepareRequestHeadersForHttp2(ctx);
      if (!ctx.clientToProxyRequest) {
        // a direct request: send cookie crumbs as separate fields, as Chrome does over HTTP/2 (RFC 9113 8.2.3)
        splitCookieCrumbs(ctx.requestHeaders);
        Object.assign(ctx.requestHeaders, ctx.http2OnlyRequestHeaders ?? {});
      }
      return this.http2Request(ctx);
    }

    if (!ctx.requestHeaders.host && !ctx.requestHeaders.Host) {
      ctx.requestHeaders.Host = ctx.url.host;
    }
    HeadersHandler.cleanProxyHeaders(ctx);
    for (const hook of this.session.hooks) {
      await hook.beforeHttpRequest?.(ctx);
    }

    requestSettings.headers = ctx.requestHeaders;
    return this.http1Request(ctx, requestSettings);
  }

  private checkActive(ctx: IMitmRequestContext): void {
    if (this.isClosed || this.session.isClosing || ctx.requestCanceled)
      throw new CanceledPromiseError('Request canceled before dispatch');
  }

  public freeSocket(ctx: IMitmRequestContext): void {
    if (ctx.isUpgrade || ctx.isServerHttp2 || this.session.isClosing) {
      return;
    }
    const headers = ctx.responseOriginalHeaders;
    let isCloseRequested = false;

    if (headers) {
      if (headers.Connection === 'close' || headers.connection === 'close') {
        isCloseRequested = true;
      }
    }
    const socket = ctx.proxyToServerMitmSocket;
    if (!socket) return;

    if (!socket.isReusable() || isCloseRequested) {
      return socket.close();
    }

    socket.isReused = true;

    const pool = this.getSocketPoolByOrigin(ctx.url.origin);
    pool.freeSocket(socket);
  }

  public close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    try {
      this.socketSession.close();
    } catch {
      // don't need to log closing sessions
    }
    for (const pool of this.socketPoolByOrigin.values()) {
      pool.close();
    }
    this.socketPoolByOrigin.clear();
    this.socketPoolByResolvedHost.clear();
    this.events.close('error');
  }

  public async isHostAlpnH2(hostname: string, port: string): Promise<boolean> {
    const pool = this.getSocketPoolByOrigin(`${hostname}:${port}`);

    const options = { host: hostname, port, isSsl: true, keepAlive: true, servername: hostname };
    return await pool.isHttp2(false, this.createSocketConnection.bind(this, options));
  }

  public async createSocketConnection(
    options: IHttpSocketConnectOptions,
    timeoutMillis = 10e3,
  ): Promise<MitmSocket> {
    if (this.isClosed) throw new CanceledPromiseError('The request session closed');
    const session = this.session;

    const dnsLookupTime = new Date();
    const ipIfNeeded = await session.lookupDns(options.host);
    if (this.isClosed || session.isClosing)
      throw new CanceledPromiseError('The request session closed');

    const mitmSocket = new MitmSocket(session.sessionId, session.logger, {
      host: ipIfNeeded || options.host,
      port: String(options.port),
      isSsl: options.isSsl,
      servername: options.servername || options.host,
      keepAlive: options.keepAlive,
      isWebsocket: options.isWebsocket,
      keylogPath: env.sslKeylogFile,
      debug: options.debug ?? env.isDebug,
    });
    mitmSocket.dnsResolvedIp = ipIfNeeded && isIP(ipIfNeeded) ? ipIfNeeded : undefined;
    mitmSocket.dnsLookupTime = dnsLookupTime;
    this.events.on(mitmSocket, 'connect', () =>
      session.emit('socket-connect', { socket: mitmSocket }),
    );

    if (session.upstreamProxyUrl) {
      mitmSocket.setProxyUrl(session.upstreamProxyUrl);
    }

    try {
      await mitmSocket.connect(this.socketSession, timeoutMillis);
      if (this.isClosed || session.isClosing)
        throw new CanceledPromiseError('The request session closed');
    } catch (error) {
      mitmSocket.close();
      throw error;
    }

    if (options.isWebsocket) {
      mitmSocket.socket?.setNoDelay(true);
      mitmSocket.socket?.setTimeout(0);
    }
    return mitmSocket;
  }

  private async assignSocket(
    ctx: IMitmRequestContext,
    options: IHttpSocketConnectOptions & { headers: IHttpHeaders },
  ): Promise<MitmSocket> {
    ctx.setState(ResourceState.GetSocket);
    const pool = this.getSocketPoolByOrigin(ctx.url.origin);

    options.isSsl = ctx.isSSL;
    options.keepAlive = !(
      (options.headers.connection ?? options.headers.Connection) as string
    )?.match(/close/i);
    options.isWebsocket = ctx.isUpgrade;

    const mitmSocket = await pool.getSocket(
      options.isWebsocket,
      this.createSocketConnection.bind(this, options, ctx.connectTimeoutMillis),
    );
    MitmRequestContext.assignMitmSocket(ctx, mitmSocket);
    return mitmSocket;
  }

  /**
   * Whether a connection opened for one host can carry requests for `hostname`. Its certificate must be valid
   * for that host. If the certificate names are unknown, the connection is only shared when certificates aren't
   * being verified.
   */
  private canShareConnection(mitmSocket: MitmSocket, hostname: string): boolean {
    if (!mitmSocket) return false;
    if (mitmSocket.serverName && mitmSocket.serverName === hostname) return true;
    const isValid = mitmSocket.isCertificateValidFor(hostname);
    if (isValid === undefined) return !this.rejectUnauthorized;
    return isValid;
  }

  private getSocketPoolByOrigin(origin: string): SocketPool {
    let lookup = origin.split('://').pop() ?? origin;
    if (!lookup.includes(':') && origin.includes('://')) {
      const isSecure = origin.startsWith('wss://') || origin.startsWith('https://');
      if (isSecure) lookup += ':443';
      else lookup += ':80';
    }
    let pool = this.socketPoolByOrigin.get(lookup);
    if (!pool) {
      pool = new SocketPool(lookup, this.maxConnectionsPerOrigin, this.session);
      this.socketPoolByOrigin.set(lookup, pool);
    }
    return pool;
  }

  private async http1Request(
    ctx: IMitmRequestContext,
    requestSettings: http.RequestOptions,
  ): Promise<http.ClientRequest> {
    this.checkActive(ctx);
    const httpModule = ctx.isSSL ? https : http;
    ctx.setState(ResourceState.CreateProxyToServerRequest);

    let didHaveFlushErrors = false;

    const mitmSocket = ctx.proxyToServerMitmSocket;
    if (!mitmSocket) throw new Error('No socket assigned to the request');
    mitmSocket.receivedEOF = false;
    const request = httpModule.request({
      ...requestSettings,
      createConnection: () => mitmSocket.socket,
      // no agent: the request uses the socket from createConnection
      agent: undefined,
    });

    request.on('error', error => {
      this.logger.info(`MitmHttpRequest.Http1SendRequestError`, {
        request: requestSettings,
        error,
      });
    });

    const flushListener = this.events.once(request, 'error', error => {
      if (error.code === 'ECONNRESET') {
        didHaveFlushErrors = true;
      }
    });

    let responseCallbackArgs: any[] | null = null;
    let upgradeCallbackArgs: any[] | null = null;
    request.once('response', (...args: any[]) => {
      responseCallbackArgs = args;
    });
    request.once('upgrade', (...args: any[]) => {
      upgradeCallbackArgs = args;
    });

    // we have to rebroadcast because this function is async, so the handlers can register late
    const rebroadcastMissedEvent = (
      event: string | symbol,
      handler: (...args: any[]) => void,
    ): http.ClientRequest => {
      if (event === 'response' && responseCallbackArgs) {
        handler(...responseCallbackArgs);
        responseCallbackArgs = null;
      }
      if (event === 'upgrade' && upgradeCallbackArgs) {
        handler(...upgradeCallbackArgs);
        upgradeCallbackArgs = null;
      }
      // hand off to another fn
      if (event === 'error') this.events.off(flushListener);
      return request;
    };
    const originalOn = request.on.bind(request);
    const originalOnce = request.once.bind(request);
    request.on = function onOverride(event, handler): http.ClientRequest {
      originalOn(event, handler);
      return rebroadcastMissedEvent(event, handler);
    };
    request.once = function onOverride(event, handler): http.ClientRequest {
      originalOnce(event, handler);
      return rebroadcastMissedEvent(event, handler);
    };

    // if re-using, we need to make sure the connection can still be written to by probing it
    if (mitmSocket.isReused) {
      if (!request.headersSent) request.flushHeaders();
      // give this 100 ms to flush (go is on a wait timer right now)
      await new Promise(resolve => setTimeout(resolve, 100));
      // A server that answers at once and then closes the connection (Connection: close) has already handled
      // the request: sending it again on a new socket would make the website see it twice.
      const hasAnswer = responseCallbackArgs !== null || upgradeCallbackArgs !== null;
      if (!hasAnswer && (didHaveFlushErrors || mitmSocket.isClosing || mitmSocket.receivedEOF)) {
        mitmSocket.close();
        await this.assignSocket(ctx, requestSettings as any);
        return this.http1Request(ctx, requestSettings);
      }
    }
    return request;
  }

  /////// ////////// Http2 helpers //////////////////////////////////////////////////////////////////

  private async http2Request(ctx: IMitmRequestContext): Promise<http2.ClientHttp2Stream> {
    this.checkActive(ctx);
    const client = await this.createHttp2Session(ctx);
    this.checkActive(ctx);
    ctx.setState(ResourceState.CreateProxyToServerRequest);
    // Node ignores priority options since 24.2 and 22.23 (DEP0194). The MITM socket adds Chrome's stream priority
    // to each HEADERS frame instead, from the request's `priority` header (mitm-socket/go/h2_priority.go, #47).
    const request = client.request(ctx.requestHeaders, {
      waitForTrailers: true,
      ...(ctx.method === 'DELETE' ? { endStream: false } : {}),
    });
    const active = this.pushParents.get(client) ?? new Set<IMitmRequestContext>();
    this.pushParents.set(client, active);
    active.add(ctx);
    request.once('close', () => active.delete(ctx));
    return request;
  }

  private async createHttp2Session(ctx: IMitmRequestContext): Promise<ClientHttp2Session> {
    const origin = ctx.url.origin;
    const originSocketPool = this.getSocketPoolByOrigin(origin);
    const existing = originSocketPool.getHttp2Session();
    const reuse = (
      reusedSocket: MitmSocket,
      reusedClient: ClientHttp2Session,
    ): ClientHttp2Session => {
      const previous = ctx.proxyToServerMitmSocket;
      if (previous !== reusedSocket) {
        MitmRequestContext.assignMitmSocket(ctx, reusedSocket);
        if (previous && !originSocketPool.hasSession(previous)) previous.close();
      }
      return reusedClient;
    };
    if (existing) return reuse(existing.mitmSocket, existing.client);

    if (ctx.dnsResolvedIp) {
      // Like Chrome, send requests for another host on an open HTTP/2 connection to the same IP address,
      // but only if that connection's certificate is valid for this host.
      const port = ctx.url.port || (ctx.isSSL ? 443 : 80);
      const resolvedHost = `${ctx.dnsResolvedIp}:${port}`;
      const sharedPool = this.socketPoolByResolvedHost.get(resolvedHost);
      if (!sharedPool) {
        this.socketPoolByResolvedHost.set(resolvedHost, originSocketPool);
      } else if (sharedPool !== originSocketPool) {
        const shared = sharedPool.getHttp2Session();
        if (shared && this.canShareConnection(shared.mitmSocket, ctx.url.hostname)) {
          return reuse(shared.mitmSocket, shared.client);
        }
      }
    }

    const clientToProxyH2Session = (ctx.clientToProxyRequest as Http2ServerRequest)?.stream
      ?.session;

    ctx.setState(ResourceState.CreateH2Session);

    const settings: IHttp2ConnectSettings = {
      settings: clientToProxyH2Session?.remoteSettings,
      localWindowSize: clientToProxyH2Session?.state.localWindowSize,
    };
    for (const hook of this.session.hooks) {
      await hook.onHttp2SessionConnect?.(ctx, settings);
    }

    const mitmSocket = ctx.proxyToServerMitmSocket;
    const socket = mitmSocket?.socket;
    if (!mitmSocket || !socket) throw new Error('No socket assigned to the request');

    const connectPromise = new Resolvable<void>();
    const proxyToServerH2Client = http2.connect(
      origin,
      {
        settings: settings.settings,
        createConnection: () => socket,
      },
      async remoteSession => {
        if ('setLocalWindowSize' in remoteSession && settings.localWindowSize) {
          // @ts-ignore
          remoteSession.setLocalWindowSize(settings.localWindowSize);
          await new Promise(setImmediate);
        }
        connectPromise.resolve();
      },
    );

    // a connect that fails must fail the request, not leave it waiting forever (#213)
    const onConnectError = (error: Error): void => connectPromise.reject(error, true);
    const onConnectClose = (): void =>
      connectPromise.reject(new Error('The HTTP/2 connection closed before it was ready'), true);
    proxyToServerH2Client.once('error', onConnectError);
    proxyToServerH2Client.once('close', onConnectClose);

    const binding = new Http2SessionBinding(
      clientToProxyH2Session,
      proxyToServerH2Client,
      this.events,
      this.session.logger,
      {
        origin,
      },
    );
    this.events.on(proxyToServerH2Client, 'stream', async (stream, headers, flags, rawHeaders) => {
      // Node emits pushes on the connection without exposing the parent id.
      // Refuse ambiguous pushes instead of attaching them to another client.
      const parents = this.pushParents.get(proxyToServerH2Client);
      const parent = parents?.size === 1 ? parents.values().next().value : undefined;
      if (!parent?.clientToProxyRequest) {
        stream.close(http2.constants.NGHTTP2_REFUSED_STREAM);
        return;
      }
      try {
        const pushPromise = new Http2PushPromiseHandler(parent, stream, headers, flags, rawHeaders);
        await pushPromise.onRequest();
      } catch (error) {
        if (!stream.destroyed) stream.close(http2.constants.NGHTTP2_CANCEL);
        this.logger.warn('Http2.ClientToProxy.ReadPushPromiseError', {
          rawHeaders,
          error,
        });
      }
    });
    this.events.on(proxyToServerH2Client, 'origin', origins => {
      for (const svcOrigin of origins) {
        let svcHostname: string;
        try {
          svcHostname = new URL(svcOrigin).hostname;
        } catch {
          continue;
        }
        if (!this.canShareConnection(mitmSocket, svcHostname)) continue;
        this.getSocketPoolByOrigin(svcOrigin).registerHttp2Session(
          proxyToServerH2Client,
          mitmSocket,
          binding,
        );
      }
    });

    originSocketPool.registerHttp2Session(proxyToServerH2Client, mitmSocket, binding);

    try {
      await connectPromise.promise;
    } finally {
      proxyToServerH2Client.off('error', onConnectError);
      proxyToServerH2Client.off('close', onConnectClose);
    }
    return proxyToServerH2Client;
  }
}

function splitCookieCrumbs(headers: IHttpHeaders): void {
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== 'cookie' || typeof value !== 'string') continue;
    const crumbs = value.split('; ').filter(Boolean);
    if (crumbs.length > 1) headers[name] = crumbs;
  }
}

/**
 * Website certificates are verified unless a session sets allowInsecureCertificates,
 * or the environment sets ULX_MITM_ALLOW_INSECURE=true. A session setting wins over the environment.
 */
function shouldVerifyCertificates(
  session: Pick<RequestSession, 'allowInsecureCertificates'>,
): boolean {
  const allowInsecure = session.allowInsecureCertificates ?? env.allowInsecure;
  return allowInsecure !== true;
}
