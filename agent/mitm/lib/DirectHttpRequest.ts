import * as http from 'http';
import * as http2 from 'http2';
import { Readable } from 'stream';
import BodyRecorder from './BodyRecorder';
import { URL } from 'url';
import TimeoutError from '@stag-org/commons/interfaces/TimeoutError';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import OriginType from '@stag-org/unblocked-specification/agent/net/OriginType';
import RequestSession from '../handlers/RequestSession';
import HeadersHandler from '../handlers/HeadersHandler';
import InterceptorHandler from '../handlers/InterceptorHandler';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import abortUpstream from './abortUpstream';
import ResourceState from '../interfaces/ResourceState';
import MitmRequestContext from './MitmRequestContext';
import { parseRawHeaders } from './Utils';

export interface IDirectHttpRequestOptions {
  url: URL;
  method: string;
  /** Request headers, in the order Chrome would send them. The emulator's hooks reorder and complete them. */
  headers: IHttpHeaders;
  /** Headers to add only on an HTTP/2 connection, after the others (eg, priority). */
  http2OnlyHeaders?: IHttpHeaders;
  body?: Buffer;
  resourceType: IResourceType;
  originType: OriginType;
  hasUserGesture?: boolean;
  isUserNavigation?: boolean;
  documentUrl?: string;
  isFromRedirect?: boolean;
  previousUrl?: string;
  timeoutMs?: number;
}

export interface IDirectHttpResponse {
  context: IMitmRequestContext;
  /** The response body as the server sent it (still content-encoded). */
  body: Buffer;
}

/**
 * Sends one request from Hero itself, with no browser behind it, through a session's MITM stack: the same
 * emulator hooks (headers, HTTP/2 settings), connection pool, DNS, upstream proxy and TLS ClientHello as the
 * session's browser requests. It does not follow redirects or handle cookies: the caller does.
 */
export default class DirectHttpRequest {
  public static defaultTimeoutMs = 60e3;

  public readonly context: IMitmRequestContext;
  private readonly timeoutMs: number;
  private isDone = false;
  private released = false;

  constructor(
    private readonly requestSession: RequestSession,
    private readonly options: IDirectHttpRequestOptions,
  ) {
    this.timeoutMs = options.timeoutMs ?? DirectHttpRequest.defaultTimeoutMs;
    this.context = MitmRequestContext.createDirect({
      requestSession,
      url: options.url,
      method: options.method,
      requestHeaders: { ...options.headers },
      resourceType: options.resourceType,
      originType: options.originType,
      hasUserGesture: options.hasUserGesture,
      isUserNavigation: options.isUserNavigation,
      documentUrl: options.documentUrl,
      isFromRedirect: options.isFromRedirect,
      previousUrl: options.previousUrl,
      connectTimeoutMillis: Math.min(this.timeoutMs, 30e3),
    });
    this.context.http2OnlyRequestHeaders = options.http2OnlyHeaders;
  }

  public async send(): Promise<IDirectHttpResponse> {
    let timeout: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(
        () =>
          reject(
            new TimeoutError(
              `Timeout waiting for a response to ${this.options.method} ${this.options.url.href}`,
            ),
          ),
        this.timeoutMs,
      ).unref();
    });
    try {
      return await Promise.race([this.run(), timeoutPromise]);
    } catch (error) {
      this.context.requestCanceled = true;
      this.abort();
      this.context.setState(ResourceState.Error);
      throw error;
    } finally {
      this.isDone = true;
      clearTimeout(timeout);
      this.context.events.close();
    }
  }

  private async run(): Promise<IDirectHttpResponse> {
    const ctx = this.context;
    const session = this.requestSession;
    if (session.isClosing) throw new CanceledPromiseError('The session is closing');

    ctx.setState(ResourceState.InterceptHandler);
    const decision = await session.willInterceptRequest(
      ctx.url,
      ctx.resourceType,
      InterceptorHandler.getRequestDetails(ctx),
    );
    if (decision) {
      ctx.didInterceptResource = true;
      if (typeof decision === 'object') ctx.blockedBy = decision.blockedBy;
      ctx.setState(ResourceState.Intercepted);
      const reason = ctx.blockedBy
        ? `(${ctx.blockedBy})`
        : '(blockedResourceUrls/blockedResourceTypes)';
      throw new Error(`The session blocks this url ${reason}: ${ctx.url.href}`);
    }

    if (this.isDone) throw new CanceledPromiseError('Request timed out');
    const request = await session.requestAgent.request(ctx).catch(error => {
      // The timeout path may have run before socket assignment completed.
      if (this.isDone) this.abort();
      throw error;
    });
    ctx.proxyToServerRequest = request;
    if (this.isDone) {
      request.once('error', () => null);
      this.abort();
      throw new CanceledPromiseError('Request timed out while connecting');
    }

    const responsePromise = new Promise<[any, number?, string[]?]>((resolve, reject) => {
      // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
      ctx.events.once(request, 'response', (response, flags, rawHeaders) =>
        resolve([response, flags, rawHeaders]),
      );
      ctx.events.on(request, 'error', reject);
      if (ctx.isServerHttp2) {
        const stream = request as http2.ClientHttp2Stream;
        ctx.events.once(stream, 'close', () =>
          reject(new Error(`HTTP/2 stream closed before a response (code ${stream.rstCode})`)),
        );
      }
      if (ctx.proxyToServerMitmSocket) {
        ctx.events.once(ctx.proxyToServerMitmSocket, 'close', () =>
          reject(new Error('Socket closed before a response was received')),
        );
      }
    });
    // don't leave an unhandled rejection if writing the body fails first
    responsePromise.catch(() => null);

    await this.writeRequestBody(request);
    const [response, , rawHeaders] = await responsePromise;
    this.readResponseHead(response, rawHeaders);

    await session.willSendHttpResponse(ctx);
    const body = await this.readResponseBody();

    if (this.isDone) throw new CanceledPromiseError('Request timed out');
    session.requestAgent.freeSocket(ctx);
    this.released = true;
    await session.didSendHttpResponse(ctx);
    ctx.setState(ResourceState.End);
    return { context: ctx, body };
  }

  private async writeRequestBody(
    request: http.ClientRequest | http2.ClientHttp2Stream,
  ): Promise<void> {
    const ctx = this.context;
    ctx.setState(ResourceState.WriteProxyToServerRequestBody);
    ctx.requestPostDataStream = Readable.from(this.options.body?.length ? [this.options.body] : []);
    await this.requestSession.willSendHttpRequestBody(ctx);

    if (!(request instanceof http.ClientRequest)) {
      // the stream is created waiting for trailers (as for browser requests): end it without any
      const stream = request as http2.ClientHttp2Stream;
      ctx.events.once(stream, 'wantTrailers', () => stream.sendTrailers({}));
    }

    const data = new BodyRecorder(this.requestSession.maxRecordedBodyBytes);
    for await (const chunk of ctx.requestPostDataStream) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (this.isDone) throw new CanceledPromiseError('Request timed out');
      data.add(buffer);
      request.write(buffer);
    }
    delete ctx.requestPostDataStream;
    await new Promise<void>(resolve => request.end(resolve));
    if (data.isTooLarge) ctx.requestPostDataTooLargeToRecord = true;
    else if (data.body?.length) ctx.requestPostData = data.body;
  }

  private readResponseHead(
    response: http.IncomingMessage | http2.IncomingHttpHeaders,
    rawHeaders?: string[],
  ): void {
    const ctx = this.context;
    ctx.setState(ResourceState.ServerToProxyOnResponse);
    ctx.responseTime = Date.now();
    if (response instanceof http.IncomingMessage) {
      ctx.status = response.statusCode;
      ctx.statusMessage = response.statusMessage;
      ctx.serverToProxyResponse = response;
      ctx.responseOriginalHeaders = parseRawHeaders(response.rawHeaders);
    } else {
      ctx.status = Number(response[':status']);
      ctx.serverToProxyResponse = ctx.proxyToServerRequest as http2.ClientHttp2Stream;
      ctx.responseOriginalHeaders = parseRawHeaders(rawHeaders ?? []);
    }
    ctx.originalStatus = ctx.status;
    if (ctx.status !== undefined) ctx.statusMessage ??= http.STATUS_CODES[ctx.status];
    ctx.responseHeaders = HeadersHandler.cleanResponseHeaders(ctx, ctx.responseOriginalHeaders);
    ctx.responseUrl = ctx.url.href;
    // NOTE: unlike browser requests, don't track redirects in the request session (it would make the browser's
    // next request to that url look like it came from a redirect)
    const redirectUrl = HeadersHandler.checkForRedirectResponseLocation(ctx);
    if (redirectUrl) ctx.redirectedToUrl = redirectUrl.href;
  }

  private async readResponseBody(): Promise<Buffer> {
    const ctx = this.context;
    const response = ctx.serverToProxyResponse;
    if (!response) throw new Error('No response to read');
    ctx.setState(ResourceState.WriteProxyToClientResponseBody);

    if (!(response instanceof http.IncomingMessage)) {
      ctx.events.once(response, 'trailers', (headers: http2.IncomingHttpHeaders) => {
        // node leaves no header undefined in a received header map
        ctx.responseTrailers = { ...headers } as IHttpHeaders;
      });
    }

    ctx.responseBodySize = 0;
    ctx.responseBodyStream = response;
    await this.requestSession.willSendHttpResponseBody(ctx);
    const chunks: Buffer[] = [];
    // a hook can replace the body stream
    for await (const chunk of ctx.responseBodyStream ?? response) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      ctx.responseBodySize += buffer.length;
      chunks.push(buffer);
    }
    delete ctx.responseBodyStream;

    if (response instanceof http.IncomingMessage && response.rawTrailers?.length) {
      ctx.responseTrailers = parseRawHeaders(response.rawTrailers);
    }
    return Buffer.concat(chunks);
  }

  private abort(): void {
    if (!this.released) abortUpstream(this.context);
  }
}
