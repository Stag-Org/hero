import Log from '@stag-org/commons/lib/Logger';
import * as http from 'http';
import * as http2 from 'http2';
import { ClientHttp2Stream } from 'http2';
import IMitmRequestContext, { IMitmRequestStart } from '../interfaces/IMitmRequestContext';
import InterceptorHandler from './InterceptorHandler';
import HeadersHandler from './HeadersHandler';
import MitmRequestContext from '../lib/MitmRequestContext';
import HttpResponseCache from '../lib/HttpResponseCache';
import abortUpstream from '../lib/abortUpstream';
import ResourceState from '../interfaces/ResourceState';

const { log } = Log(module);

export default abstract class BaseHttpHandler {
  public readonly context: IMitmRequestContext;

  protected abstract onError(kind: string, error: Error): void;

  protected constructor(
    request: IMitmRequestStart,
    isUpgrade: boolean,
    responseCache: HttpResponseCache | null,
  ) {
    this.context = MitmRequestContext.create({ ...request, isUpgrade }, responseCache);
  }

  /** Resolves undefined when the request was intercepted, the session closed, or the request failed. */
  protected async createProxyToServerRequest(): Promise<
    http.ClientRequest | http2.ClientHttp2Stream | undefined
  > {
    const context = this.context;
    const session = context.requestSession;
    if (!session) return;

    try {
      // track request
      session.lookupSourceRedirect(this.context);
      session.emit('request', MitmRequestContext.toEmittedResource(this.context));

      if (session.isClosing) {
        context.setState(ResourceState.SessionClosed);
        return;
      }

      // need to determine resource type before blocking
      await HeadersHandler.determineResourceType(context);

      if (await InterceptorHandler.shouldIntercept(context)) {
        context.setState(ResourceState.Intercepted);
        log.info(`Http.RequestBlocked`, {
          sessionId: session.sessionId,
          url: context.url.href,
        });
        await context.browserHasRequested;
        session.emit('response', MitmRequestContext.toEmittedResource(this.context));
        // already wrote reply
        return;
      }

      // do one more check on the session before doing a connect
      if (session.isClosing) {
        context.setState(ResourceState.SessionClosed);
        return;
      }

      const request = await session.requestAgent.request(context);
      this.context.proxyToServerRequest = request;
      // The client may have disconnected while the connection was opening.
      if (!context.requestSession) {
        request.once('error', () => null);
        abortUpstream(context);
        return;
      }
      this.context.events.on(
        request,
        'error',
        this.onError.bind(this, 'ProxyToServer.RequestError'),
      );

      if (this.context.isServerHttp2) {
        const h2Request = request as ClientHttp2Stream;
        this.bindHttp2ErrorListeners('ProxyToH2Server', h2Request, h2Request.session ?? null);
      }

      return this.context.proxyToServerRequest;
    } catch (err) {
      if (!context.requestSession) abortUpstream(context);
      else this.onError('ProxyToServer.RequestHandlerError', err as Error);
    }
  }

  /**
   * Reads a request object from the context. cleanup() clears them, so work that is still running for a request
   * that already ended stops here (as a TypeError used to stop it).
   */
  protected live<K extends keyof IMitmRequestContext>(key: K): NonNullable<IMitmRequestContext[K]> {
    const value = this.context[key];
    if (value === null || value === undefined) {
      throw new Error(`Request is no longer active (no ${String(key)})`);
    }
    return value as NonNullable<IMitmRequestContext[K]>;
  }

  protected cleanup(): void {
    this.context.events.close('error');
    this.context.proxyToServerRequest = undefined;
    this.context.clientToProxyRequest = null;
    this.context.requestSession = undefined;
    this.context.proxyToClientResponse = undefined;
    this.context.proxyToServerMitmSocket = undefined;
    this.context.cacheHandler = null;
    this.context.browserHasRequested = undefined;
  }

  protected bindHttp2ErrorListeners(
    source: string,
    stream: http2.Http2Stream,
    session: http2.Http2Session | null,
  ): void {
    const events = this.context.events;
    if (!stream.listenerCount('error')) {
      events.on(stream, 'error', this.onError.bind(this, `${source}.Http2StreamError`));
    }

    events.once(stream, 'close', () => {
      const code = stream.rstCode;
      if (!code) return;
      this.onError(`${source}.Http2StreamError`, new Error(`Stream Closed ${code}`));
    });

    if (session && !session.listenerCount('error')) {
      events.on(session, 'error', this.onError.bind(this, `${source}.Http2SessionError`));
    }
  }
}
