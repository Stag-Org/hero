import * as http2 from 'http2';
import { ClientHttp2Stream, ServerHttp2Stream } from 'http2';
import Log, { hasBeenLoggedSymbol } from '@stag-org/commons/lib/Logger';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import MitmRequestContext from '../lib/MitmRequestContext';
import { waitForDrain } from '../lib/Utils';
import InterceptorHandler from './InterceptorHandler';
import HeadersHandler from './HeadersHandler';
import ResourceState from '../interfaces/ResourceState';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import RequestSession from './RequestSession';

const { log } = Log(module);

export default class Http2PushPromiseHandler {
  private readonly context: IMitmRequestContext;
  private onResponseHeadersPromise?: Promise<boolean>;
  private logger: IBoundLog;
  private readonly session: RequestSession;

  constructor(
    readonly parentContext: IMitmRequestContext,
    serverPushStream: http2.ClientHttp2Stream,
    readonly requestHeaders: http2.IncomingHttpHeaders & http2.IncomingHttpStatusHeader,
    flags: number,
    rawHeaders: string[],
  ) {
    const session = parentContext.requestSession;
    if (!session) throw new Error('Http2 push received after its request closed');
    this.session = session;
    const sessionId = session.sessionId;
    this.logger = session.logger.createChild(module);
    log.info('Http2Client.pushReceived', { sessionId, requestHeaders, flags });
    this.logger.info('Http2Client.pushReceived', { requestHeaders, flags });
    this.context = MitmRequestContext.createFromHttp2Push(parentContext, rawHeaders);
    this.context.events.on(serverPushStream, 'error', error => {
      this.logger.warn('Http2.ProxyToServer.PushStreamError', {
        error,
      });
    });

    this.context.serverToProxyResponse = serverPushStream;
    this.session.lookupSourceRedirect(this.context);
    this.context.setState(ResourceState.ServerToProxyPush);
    this.session.emit('request', MitmRequestContext.toEmittedResource(this.context));
  }

  public async onRequest(): Promise<void> {
    const pushContext = this.context;
    const parentContext = this.parentContext;
    const session = this.session;
    const serverPushStream = this.context.serverToProxyResponse as http2.ClientHttp2Stream;

    this.onResponseHeadersPromise = new Promise<boolean>(resolve => {
      const events = this.context.events;
      events.once(serverPushStream, 'close', () => resolve(false));
      events.once(serverPushStream, 'error', () => resolve(false));
      events.once(serverPushStream, 'trailers', headers => {
        pushContext.responseTrailers = headers as IHttpHeaders;
      });
      events.once(serverPushStream, 'push', (responseHeaders, responseFlags, rawHeaders) => {
        MitmRequestContext.readHttp2Response(
          pushContext,
          serverPushStream,
          responseHeaders[':status'],
          rawHeaders,
        );
        resolve(true);
      });
    });

    if (await InterceptorHandler.shouldIntercept(pushContext)) {
      await pushContext.browserHasRequested;
      session.emit('response', MitmRequestContext.toEmittedResource(pushContext));
      pushContext.setState(ResourceState.Intercepted);
      this.cleanupEventListeners();
      return serverPushStream.close(http2.constants.NGHTTP2_CANCEL);
    }

    HeadersHandler.cleanPushHeaders(pushContext);

    if (serverPushStream.destroyed) {
      this.cleanupEventListeners();
      pushContext.setState(ResourceState.PrematurelyClosed);
      return;
    }

    const clientToProxyRequest = parentContext.clientToProxyRequest as http2.Http2ServerRequest;
    pushContext.setState(ResourceState.ProxyToClientPush);
    try {
      clientToProxyRequest.stream.pushStream(
        pushContext.requestHeaders,
        this.onClientPushPromiseCreated.bind(this),
      );
    } catch (error) {
      serverPushStream.close(http2.constants.NGHTTP2_CANCEL);
      this.cleanupEventListeners();
      this.logger.warn('Http2.ClientToProxy.CreatePushStreamError', {
        error,
      });
    }
  }

  private async onClientPushPromiseCreated(
    createPushStreamError: Error | null,
    proxyToClientPushStream: ServerHttp2Stream,
  ): Promise<void> {
    this.context.setState(ResourceState.ProxyToClientPushResponse);
    const serverToProxyPushStream = this.context.serverToProxyResponse as ClientHttp2Stream;
    const cache = this.context.cacheHandler;
    const session = this.session;
    const events = this.context.events;

    if (createPushStreamError) {
      serverToProxyPushStream.close(http2.constants.NGHTTP2_CANCEL);
      this.cleanupEventListeners();
      this.logger.warn('Http2.ClientToProxy.PushStreamError', {
        error: createPushStreamError,
      });
      return;
    }
    // createFromHttp2Push always makes one
    if (!cache) return;

    events.on(proxyToClientPushStream, 'error', pushError => {
      this.logger.warn('Http2.ClientToProxy.PushStreamError', {
        error: pushError,
      });
    });

    events.on(serverToProxyPushStream, 'headers', additional => {
      if (!proxyToClientPushStream.destroyed) proxyToClientPushStream.additionalHeaders(additional);
    });

    events.once(proxyToClientPushStream, 'close', () => {
      if (!serverToProxyPushStream.destroyed)
        serverToProxyPushStream.close(http2.constants.NGHTTP2_CANCEL);
    });
    try {
      const receivedHeaders = await this.onResponseHeadersPromise;
      if (
        !receivedHeaders ||
        proxyToClientPushStream.destroyed ||
        serverToProxyPushStream.destroyed
      ) {
        if (!proxyToClientPushStream.destroyed)
          proxyToClientPushStream.close(http2.constants.NGHTTP2_CANCEL);
        return;
      }
      cache.onHttp2PushStream();
      proxyToClientPushStream.respond(
        { ...this.context.responseHeaders, ':status': this.context.status ?? 200 },
        { waitForTrailers: true },
      );
      this.context.setState(ResourceState.ServerToProxyPushResponse);
      this.context.responseBodySize = 0;
      try {
        for await (const chunk of serverToProxyPushStream) {
          if (proxyToClientPushStream.destroyed) return;
          this.context.responseBodySize += Buffer.byteLength(chunk);
          cache.onResponseData(chunk);
          const canWriteMore = proxyToClientPushStream.write(chunk);
          if (!canWriteMore) await waitForDrain(proxyToClientPushStream);
        }
      } catch (error) {
        // Node may report a premature close on the writable half of a
        // read-only push after delivering END_STREAM with trailers.
        if (
          (error as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE' ||
          !serverToProxyPushStream.readableEnded ||
          serverToProxyPushStream.rstCode !== 0 ||
          !this.context.responseTrailers
        )
          throw error;
      }
      if (proxyToClientPushStream.destroyed) return;
      await new Promise<void>((resolve, reject) => {
        events.once(proxyToClientPushStream, 'close', resolve);
        events.once(proxyToClientPushStream, 'error', reject);
        events.once(proxyToClientPushStream, 'wantTrailers', () => {
          try {
            if (!proxyToClientPushStream.destroyed)
              proxyToClientPushStream.sendTrailers(this.context.responseTrailers ?? {});
            resolve();
          } catch (error) {
            reject(error);
          }
        });
        proxyToClientPushStream.end();
      });
      cache.onResponseEnd();

      await HeadersHandler.determineResourceType(this.context);
      await this.context.browserHasRequested;
      session.emit('response', MitmRequestContext.toEmittedResource(this.context));
    } catch (writeError) {
      this.onHttp2PushError('Http2PushProxyToClient.UnhandledError', writeError as Error);
      if (!proxyToClientPushStream.destroyed) proxyToClientPushStream.destroy();
    } finally {
      this.cleanupEventListeners();
    }
  }

  private cleanupEventListeners(): void {
    this.context.events.close('error');
  }

  private onHttp2PushError(kind: string, error: Error): void {
    const isCanceled = error instanceof CanceledPromiseError;

    this.context.setState(ResourceState.Error);
    this.session?.emit('http-error', {
      request: MitmRequestContext.toEmittedResource(this.context),
      error,
    });

    if (
      !isCanceled &&
      !this.session?.isClosing &&
      !(error as unknown as Record<symbol, boolean | undefined>)[hasBeenLoggedSymbol]
    ) {
      this.logger.info(`MitmHttpRequest.${kind}`, {
        request: `H2PUSH: ${this.context.url.href}`,
        error,
      });
    }
    this.cleanupEventListeners();
  }
}
