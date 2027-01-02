import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import Log, { hasBeenLoggedSymbol } from '@stag-org/commons/lib/Logger';
import * as http from 'http';
import { Readable } from 'stream';
import { ClientHttp2Stream, constants, Http2ServerRequest, Http2ServerResponse } from 'http2';
import { CertificateError } from '@stag-org/unblocked-agent-mitm-socket';
import IMitmRequestContext, { IMitmRequestStart } from '../interfaces/IMitmRequestContext';
import abortUpstream from '../lib/abortUpstream';
import ResourceState from '../interfaces/ResourceState';
import HttpResponseCache from '../lib/HttpResponseCache';
import BodyRecorder from '../lib/BodyRecorder';
import MitmRequestContext from '../lib/MitmRequestContext';
import { parseRawHeaders, waitForDrain } from '../lib/Utils';
import BaseHttpHandler from './BaseHttpHandler';
import HeadersHandler from './HeadersHandler';

const { log } = Log(module);

export default class HttpRequestHandler extends BaseHttpHandler {
  private released = false;
  private earlyResponse = false;
  protected static responseCache = new HttpResponseCache();

  constructor(request: IMitmRequestStart) {
    super(request, false, HttpRequestHandler.responseCache);
    this.context.setState(ResourceState.ClientToProxyRequest);

    // register error listeners first
    this.bindErrorListeners();
  }

  public async onRequest(): Promise<void> {
    try {
      const clientToProxyRequest = this.live('clientToProxyRequest');
      // The HTTP/2 compatibility wrapper already buffers until the first read.
      // Explicit pause() also stalls its underlying stream, including END_STREAM.
      if (!(clientToProxyRequest instanceof Http2ServerRequest)) clientToProxyRequest.pause();

      const proxyToServerRequest = await this.createProxyToServerRequest();
      if (!proxyToServerRequest) {
        clientToProxyRequest.resume();
        this.cleanup();
        return;
      }
      this.forwardEarlyHints(proxyToServerRequest);
      if (this.context.isServerHttp2) {
        this.context.events.once(proxyToServerRequest as ClientHttp2Stream, 'trailers', headers => {
          this.context.responseTrailers = headers;
        });
      }

      type HttpServerResponse = [
        response: NonNullable<IMitmRequestContext['serverToProxyResponse']>,
        flags?: number,
        rawHeaders?: string[],
      ];
      const responsePromise = new Promise<HttpServerResponse>(resolve =>
        this.context.events.once(proxyToServerRequest, 'response', (r, flags, headers) =>
          resolve([r, flags, headers]),
        ),
      );

      // Keep the reader paused until the body hook and forwarding iterator are ready.
      const socketClosedPromise = this.live('proxyToServerMitmSocket').closedPromise.promise;

      // Upload completion is not a response. An origin may reject a body without reading it.
      const upload = this.writeRequest().then(() => responsePromise);
      const response = await Promise.race([responsePromise, socketClosedPromise, upload]);
      if (response instanceof Date) throw new Error('Socket closed before response received');
      this.earlyResponse = !proxyToServerRequest.writableEnded;
      await this.onResponse(...response);
    } catch (err) {
      this.onError('ClientToProxy.HandlerError', err as Error);
    }
  }

  protected async onResponse(
    response: NonNullable<IMitmRequestContext['serverToProxyResponse']>,
    flags?: number,
    rawHeaders?: string[],
  ): Promise<void> {
    const context = this.context;

    context.setState(ResourceState.ServerToProxyOnResponse);

    if (response instanceof http.IncomingMessage) {
      MitmRequestContext.readHttp1Response(context, response);
    } else {
      MitmRequestContext.readHttp2Response(
        context,
        context.proxyToServerRequest as ClientHttp2Stream,
        (response as unknown as { ':status': number })[':status'],
        rawHeaders ?? [],
      );
    }
    // wait for MitmRequestContext to read this
    context.events.on(
      this.live('serverToProxyResponse'),
      'error',
      this.onError.bind(this, 'ServerToProxy.ResponseError'),
    );

    try {
      this.live('cacheHandler').onResponseHeaders();
    } catch (err) {
      return this.onError('ServerToProxy.ResponseHeadersHandlerError', err as Error);
    }

    /////// WRITE CLIENT RESPONSE //////////////////

    if (!context.proxyToClientResponse) {
      log.warn('Error.NoProxyToClientResponse', {
        sessionId: context.requestSession?.sessionId ?? null,
      });
      context.setState(ResourceState.PrematurelyClosed);
      return;
    }

    await this.live('requestSession').willSendHttpResponse(context);

    try {
      this.writeResponseHead();
    } catch (err) {
      return this.onError('ServerToProxyToClient.WriteResponseHeadError', err as Error);
    }

    try {
      await this.writeResponse();
    } catch (err) {
      return this.onError('ServerToProxyToClient.ReadWriteResponseError', err as Error);
    }

    await this.live('requestSession').didSendHttpResponse(context);

    context.setState(ResourceState.End);
    this.cleanup();
  }

  protected onError(kind: string, error: Error): void {
    if (this.context.didFailIntercept) return;
    const isCanceled = error instanceof CanceledPromiseError;

    const url = this.context.url.href;
    const { method, requestSession, proxyToClientResponse } = this.context;
    // already cleaned up
    if (!requestSession || !proxyToClientResponse) return;

    const sessionId = requestSession.sessionId;

    const resource = MitmRequestContext.toEmittedResource(this.context);
    if (!this.released) abortUpstream(this.context);
    this.context.setState(ResourceState.Error);
    requestSession.emit('http-error', {
      request: resource,
      error,
    });

    let status = 504;
    if (isCanceled) {
      status = 444;
    }
    if (
      !isCanceled &&
      !requestSession.isClosing &&
      !(error as unknown as Record<symbol, boolean | undefined>)[hasBeenLoggedSymbol]
    ) {
      log.info(`MitmHttpRequest.${kind}`, {
        sessionId,
        request: `${method}: ${url}`,
        error,
      });
    }

    try {
      if (proxyToClientResponse.headersSent || error?.name === CertificateError.name) {
        // Once headers are on the wire, ending normally would certify a truncated body.
        if (proxyToClientResponse.writableFinished) return;
        // Chrome gets no response for a website whose certificate fails verification. Close the request without
        // one, so the page sees a network error (as in Chrome) instead of an HTTP status.
        const http2Stream = (proxyToClientResponse as Http2ServerResponse).stream;
        if (http2Stream) http2Stream.close(constants.NGHTTP2_INTERNAL_ERROR);
        else (proxyToClientResponse as http.ServerResponse).socket?.destroy();
      } else {
        proxyToClientResponse.sendDate = false;
        proxyToClientResponse.writeHead(status);
        const errorText = (requestSession.respondWithHttpErrorStacks ? error.stack : '') ?? '';
        proxyToClientResponse.end(errorText);
      }
    } catch {
      // The downstream connection is already gone.
    } finally {
      this.cleanup();
    }
  }

  /**
   * Passes a server's 103 Early Hints on to Chrome, which starts fetching the hinted resources before the final
   * response (over HTTP/2 and HTTP/3; Chrome ignores them on HTTP/1.1). Without this, a website could tell from its
   * logs that the hint was never acted on (#259).
   */
  private forwardEarlyHints(proxyToServerRequest: http.ClientRequest | ClientHttp2Stream): void {
    const events = this.context.events;
    if (proxyToServerRequest instanceof http.ClientRequest) {
      events.on(proxyToServerRequest, 'information', info => {
        if (info.statusCode === 103) this.writeEarlyHints(info.headers);
      });
    } else {
      // an HTTP/2 stream emits 'headers' for each block of 1xx informational headers
      events.on(proxyToServerRequest, 'headers', headers => {
        if (Number(headers[':status']) === 103) this.writeEarlyHints(headers);
      });
    }
  }

  private writeEarlyHints(headers: http.IncomingHttpHeaders): void {
    const response = this.context.proxyToClientResponse;
    if (!response || response.headersSent) return;

    const hints: Record<string, string | string[]> = {};
    for (const [name, value] of Object.entries(headers)) {
      if (name.startsWith(':') || value === undefined) continue;
      hints[name] = value;
    }
    // Node sends early hints only with a Link header, as they have no other use
    if (!hints.link) return;
    // IncomingMessage joins duplicate Link fields, but writeEarlyHints expects individual values.
    if (typeof hints.link === 'string') {
      const links: string[] = [];
      let start = 0;
      let quoted = false;
      for (let i = 0; i < hints.link.length; i++) {
        const char = hints.link[i];
        if (quoted && char === '\\') i++;
        else if (char === '"') quoted = !quoted;
        else if (char === ',' && !quoted && /^\s*</.test(hints.link.slice(i + 1))) {
          links.push(hints.link.slice(start, i).trim());
          start = i + 1;
        }
      }
      if (start) hints.link = [...links, hints.link.slice(start).trim()];
    }

    try {
      response.writeEarlyHints(hints);
    } catch (error) {
      log.info('MitmHttpRequest.EarlyHintsError', {
        sessionId: this.context.requestSession?.sessionId ?? null,
        url: this.context.url.href,
        error,
      });
    }
  }

  private bindErrorListeners(): void {
    const { events } = this.context;
    const clientToProxyRequest = this.live('clientToProxyRequest');
    const proxyToClientResponse = this.live('proxyToClientResponse');
    events.on(proxyToClientResponse, 'close', () => {
      if (!proxyToClientResponse.writableFinished && !this.released)
        this.onError('DownstreamClosed', new CanceledPromiseError('Client closed'));
    });
    events.on(clientToProxyRequest, 'error', this.onError.bind(this, 'ClientToProxy.RequestError'));
    events.on(
      proxyToClientResponse,
      'error',
      this.onError.bind(this, 'ProxyToClient.ResponseError'),
    );

    if (clientToProxyRequest instanceof Http2ServerRequest) {
      const stream = clientToProxyRequest.stream;
      this.bindHttp2ErrorListeners('ClientToProxy', stream, stream.session ?? null);
    }

    if (proxyToClientResponse instanceof Http2ServerResponse) {
      const stream = proxyToClientResponse.stream;
      this.bindHttp2ErrorListeners('ProxyToClient', stream, stream.session ?? null);
    }
  }

  private async writeRequest(): Promise<void> {
    this.context.setState(ResourceState.WriteProxyToServerRequestBody);
    const proxyToServerRequest = this.live('proxyToServerRequest');
    const clientToProxyRequest = this.live('clientToProxyRequest');

    const onWriteError = (error: Error | null | undefined): void => {
      if (error && !this.earlyResponse) {
        this.onError('ProxyToServer.WriteError', error);
      }
    };

    this.context.requestPostDataStream = clientToProxyRequest;
    await this.live('requestSession').willSendHttpRequestBody(this.context);

    const recorder = new BodyRecorder(this.live('requestSession').maxRecordedBodyBytes);
    // a hook can replace the stream
    for await (const chunk of this.live('requestPostDataStream')) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      recorder.add(buffer);
      // read the browser's body only as fast as the website takes it
      if (!proxyToServerRequest.write(buffer, onWriteError)) {
        await waitForDrain(proxyToServerRequest);
      }
    }
    delete this.context.requestPostDataStream;

    HeadersHandler.sendRequestTrailers(this.context);
    await new Promise<void>(resolve => proxyToServerRequest.end(() => resolve()));
    if (recorder.isTooLarge) {
      this.context.requestPostDataTooLargeToRecord = true;
      log.info('MitmHttpRequest.PostDataTooLargeToRecord', {
        sessionId: this.context.requestSession?.sessionId ?? null,
        url: this.context.url.href,
        maxRecordedBodyBytes: this.context.requestSession?.maxRecordedBodyBytes,
      });
    } else {
      this.context.requestPostData = recorder.body ?? undefined;
    }
  }

  private writeResponseHead(): void {
    const context = this.context;
    const proxyToClientResponse = this.live('proxyToClientResponse');
    const requestSession = this.live('requestSession');
    if (context.status === undefined) throw new Error('No response status to write');

    // NOTE: nodejs won't allow an invalid status, but chrome will.
    // TODO: we should find a way to keep this status
    if (context.status > 599) {
      log.info(`MitmHttpRequest.modifyStatusResponseCode`, {
        sessionId: requestSession.sessionId,
        request: `${context.method}: ${context.url.href}`,
        actualStatus: context.status,
        responseStatus: 599,
      });
      context.status = 599;
    }

    proxyToClientResponse.statusCode = context.status;

    // write individually so we properly write header-lists
    for (const [key, value] of Object.entries(context.responseHeaders ?? {})) {
      try {
        proxyToClientResponse.setHeader(key, value);
      } catch (error) {
        log.info(`MitmHttpRequest.writeResponseHeadError`, {
          sessionId: requestSession.sessionId,
          request: `${context.method}: ${context.url.href}`,
          error,
          header: [key, value],
        });
      }
    }

    if (
      context.statusMessage &&
      context.status === context.originalStatus &&
      !('stream' in proxyToClientResponse)
    ) {
      proxyToClientResponse.statusMessage = context.statusMessage;
    }
    proxyToClientResponse.writeHead(proxyToClientResponse.statusCode);
    if (proxyToClientResponse instanceof http.ServerResponse) proxyToClientResponse.flushHeaders();
  }

  private async writeResponse(): Promise<void> {
    const context = this.context;
    const serverToProxyResponse = this.live('serverToProxyResponse');
    const proxyToClientResponse = this.live('proxyToClientResponse');

    context.setState(ResourceState.WriteProxyToClientResponseBody);

    context.responseBodySize = 0;
    const cached = this.live('cacheHandler').cacheData;
    if (cached) serverToProxyResponse.resume();
    // Let response hooks and the per-session recorder see the delivered bytes.
    context.responseBodyStream = cached
      ? Readable.from([Buffer.from(cached)])
      : serverToProxyResponse;
    await this.live('requestSession').willSendHttpResponseBody(this.context);
    // a hook can replace the stream
    for await (const chunk of this.live('responseBodyStream')) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      context.responseBodySize += buffer.length;
      const data = this.live('cacheHandler').onResponseData(buffer);
      await this.safeWriteToClient(data);
    }
    delete this.context.responseBodyStream;

    if (serverToProxyResponse instanceof http.IncomingMessage) {
      context.responseTrailers = parseRawHeaders(serverToProxyResponse.rawTrailers);
    }
    if (context.responseTrailers) {
      proxyToClientResponse.addTrailers(context.responseTrailers);
    }
    await this.finishResponse();
    // The reuse probe can receive a complete response before writeRequest
    // starts. Retire the lease only if the upload is still incomplete now.
    if (this.earlyResponse && !context.proxyToServerRequest?.writableFinished)
      abortUpstream(context);
    else this.live('requestSession').requestAgent.freeSocket(context);
    this.released = true;
    this.live('cacheHandler').onResponseEnd();

    // wait for browser request id before resolving
    await context.browserHasRequested;
    this.live('requestSession').emit('response', MitmRequestContext.toEmittedResource(context));
  }

  /**
   * Resolves once the browser can take more, so the website's body is read only as fast as the browser reads it.
   */
  private async safeWriteToClient(data: Buffer | null): Promise<void> {
    if (!data || this.isClientConnectionDestroyed()) return;

    const proxyToClientResponse = this.live('proxyToClientResponse');
    // both response types are writable streams
    const response: NodeJS.WritableStream = proxyToClientResponse;
    const canWriteMore = response.write(data, error => {
      if (error && !this.isClientConnectionDestroyed())
        this.onError('ServerToProxy.WriteResponseError', error);
    });
    if (canWriteMore || this.isClientConnectionDestroyed()) return;
    // an HTTP/2 response drains and closes with its stream
    await waitForDrain((proxyToClientResponse as Http2ServerResponse).stream ?? response);
  }

  private async finishResponse(): Promise<void> {
    const response = this.live('proxyToClientResponse');
    if (this.isClientConnectionDestroyed() || response.writableFinished) return;
    await new Promise<void>((resolve, reject) => {
      const done = (error?: Error): void => {
        response.off('finish', done);
        response.off('close', done);
        response.off('error', done);
        if (error) reject(error);
        else resolve();
      };
      response.once('finish', done);
      response.once('close', done);
      response.once('error', done);
      try {
        response.end();
      } catch (error) {
        done(error as Error);
      }
    });
  }

  private isClientConnectionDestroyed(): boolean {
    const proxyToClientResponse = this.context.proxyToClientResponse;
    if (!proxyToClientResponse) return true;
    return !!(
      proxyToClientResponse.destroyed ||
      (proxyToClientResponse as Http2ServerResponse).stream?.destroyed ||
      proxyToClientResponse.socket?.destroyed ||
      proxyToClientResponse.connection?.destroyed
    );
  }

  public static async onRequest(request: IMitmRequestStart): Promise<void> {
    const handler = new HttpRequestHandler(request);
    await handler.onRequest();
  }
}
