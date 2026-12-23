"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http2 = require("http2");
const ResourceState_1 = require("../interfaces/ResourceState");
class InterceptorHandler {
    static async shouldIntercept(ctx) {
        ctx.setState(ResourceState_1.default.InterceptHandler);
        const requestSession = ctx.requestSession;
        if (!requestSession)
            return false;
        if (requestSession.isClosing)
            return false;
        const decision = await requestSession.willInterceptRequest(ctx.url, ctx.resourceType, InterceptorHandler.getRequestDetails(ctx));
        if (!decision)
            return false;
        ctx.didInterceptResource = true;
        if (typeof decision === 'object') {
            ctx.blockedBy = decision.blockedBy;
            if (decision.failRequest) {
                InterceptorHandler.failRequest(ctx);
                return true;
            }
        }
        if (ctx.proxyToClientResponse) {
            if (ctx.clientToProxyRequest &&
                (await requestSession.didHandleInterceptResponse(ctx, ctx.clientToProxyRequest, ctx.proxyToClientResponse))) {
                ctx.responseHeaders ??= ctx.proxyToClientResponse.getHeaders();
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
    static getRequestDetails(ctx) {
        const headers = {};
        for (const [name, value] of Object.entries(ctx.requestHeaders ?? {})) {
            headers[name.toLowerCase()] = value;
        }
        return { method: ctx.method, headers };
    }
    /**
     * Fail a request the way a browser content blocker does: no response at all. HTTP/1.1 has no way to fail one
     * request, so the connection is closed (it carries only this request). An HTTP/2 stream is reset with CANCEL
     * (not REFUSED_STREAM, which Chrome retries).
     */
    static failRequest(ctx) {
        const response = ctx.proxyToClientResponse;
        if (!response)
            return;
        if (response instanceof http2.Http2ServerResponse) {
            if (!response.stream.destroyed)
                response.stream.close(http2.constants.NGHTTP2_CANCEL);
            return;
        }
        ctx.clientToProxyRequest?.socket?.destroy();
    }
}
exports.default = InterceptorHandler;
//# sourceMappingURL=InterceptorHandler.js.map