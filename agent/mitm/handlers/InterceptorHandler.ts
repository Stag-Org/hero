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
        InterceptorHandler.failRequest(ctx);
        return true;
      }
    }

    if (ctx.proxyToClientResponse) {
      if (
        ctx.clientToProxyRequest &&
        (await requestSession.didHandleInterceptResponse(
          ctx,
          ctx.clientToProxyRequest,
          ctx.proxyToClientResponse,
        ))
      ) {
        ctx.responseHeaders ??= ctx.proxyToClientResponse.getHeaders() as any;
        ctx.responseTime ??= Date.now();
        ctx.status ??= ctx.proxyToClientResponse.statusCode;
        ctx.statusMessage ??= ctx.proxyToClientResponse.statusMessage;
        ctx.didInterceptResource = true;
        return true;
      }

      let contentType = 'text/html';
      if (ctx.resourceType === 'Image') {
        contentType = `image/${ctx.url.pathname.split('.').pop()}`;
      }

      ctx.proxyToClientResponse.writeHead(200, {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
      });
      ctx.proxyToClientResponse.end('');
    }
    // don't proceed
    return true;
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
