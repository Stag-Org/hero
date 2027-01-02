import * as http2 from 'http2';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import ResourceState from '../interfaces/ResourceState';

export default class InterceptorHandler {
  public static async shouldIntercept(ctx: IMitmRequestContext): Promise<boolean> {
    ctx.setState(ResourceState.InterceptHandler);
    const requestSession = ctx.requestSession;
    if (!requestSession) return false;
    if (requestSession.isClosing) return false;

    const decision = await requestSession.willInterceptRequest(
      ctx.url,
      ctx.resourceType,
      InterceptorHandler.getRequestDetails(ctx),
    );

    if (!decision) return false;
    ctx.didInterceptResource = true;
    if (typeof decision === 'object') {
      ctx.blockedBy = decision.blockedBy;
      if (decision.failRequest) {
        ctx.didFailIntercept = true;
        InterceptorHandler.failRequest(ctx);
        return true;
      }
    }

    if (ctx.proxyToClientResponse) {
      if (ctx.clientToProxyRequest && (await this.handleLocalResponse(ctx))) return true;

      let contentType = 'text/html';
      if (ctx.resourceType === 'Image') {
        contentType = `image/${ctx.url.pathname.split('.').pop()}`;
      }

      ctx.responseHeaders = {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
      };
      ctx.status = 200;
      ctx.responseTime = Date.now();
      ctx.responseBodySize = 0;
      ctx.proxyToClientResponse.writeHead(200, ctx.responseHeaders);
      ctx.proxyToClientResponse.end('');
    }
    // don't proceed
    return true;
  }

  private static async handleLocalResponse(ctx: IMitmRequestContext): Promise<boolean> {
    const response = ctx.proxyToClientResponse!;
    const write = response.write;
    const end = response.end;
    // The hook receives the real ServerResponse, including its backpressure and
    // callback semantics. Observe only bytes supplied while the hook owns it.
    let size = 0;
    let ending = false;
    const record = (value: unknown, encoding: unknown): void => {
      if (
        ending ||
        (!Buffer.isBuffer(value) && !(value instanceof Uint8Array) && typeof value !== 'string')
      )
        return;
      const bytes =
        typeof value === 'string'
          ? Buffer.from(value, typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
          : Buffer.from(value);
      size += bytes.length;
      ctx.cacheHandler?.onResponseData(bytes);
    };
    response.write = function (...args: unknown[]) {
      record(args[0], args[1]);
      return Reflect.apply(write, response, args);
    } as typeof write;
    response.end = function (...args: unknown[]) {
      record(args[0], args[1]);
      ending = true;
      return Reflect.apply(end, response, args);
    } as typeof end;
    try {
      if (
        !(await ctx.requestSession!.didHandleInterceptResponse(
          ctx,
          ctx.clientToProxyRequest!,
          response,
        ))
      )
        return false;
      ctx.responseHeaders ??= response.getHeaders() as IHttpHeaders;
      ctx.responseTime ??= Date.now();
      ctx.status ??= response.statusCode;
      ctx.statusMessage ??= response.statusMessage;
      ctx.responseBodySize = size;
      return true;
    } finally {
      response.write = write;
      response.end = end;
    }
  }

  public static getRequestDetails(
    ctx: Pick<IMitmRequestContext, 'method' | 'requestHeaders' | 'documentUrl'>,
  ): {
    documentUrl?: string;
    method: string;
    headers: IHttpHeaders;
  } {
    const headers: IHttpHeaders = {};
    for (const [name, value] of Object.entries(ctx.requestHeaders ?? {})) {
      headers[name.toLowerCase()] = value;
    }
    return { method: ctx.method, headers, documentUrl: ctx.documentUrl };
  }

  /**
   * Fail a request the way a browser content blocker does: no response at all. HTTP/1.1 has no way to fail one
   * request, so the connection is closed (it carries only this request). An HTTP/2 stream is reset with CANCEL
   * (not REFUSED_STREAM, which Chrome retries).
   */
  private static failRequest(ctx: IMitmRequestContext): void {
    const response = ctx.proxyToClientResponse;
    if (!response) return;
    if (response instanceof http2.Http2ServerResponse) {
      if (!response.stream.destroyed) response.stream.close(http2.constants.NGHTTP2_CANCEL);
      return;
    }
    ctx.clientToProxyRequest?.socket?.destroy();
  }
}
