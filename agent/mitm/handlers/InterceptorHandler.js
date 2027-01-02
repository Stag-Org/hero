"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http2 = __importStar(require("http2"));
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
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
                ctx.didFailIntercept = true;
                InterceptorHandler.failRequest(ctx);
                return true;
            }
        }
        if (ctx.proxyToClientResponse) {
            if (ctx.clientToProxyRequest && (await this.handleLocalResponse(ctx)))
                return true;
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
    static async handleLocalResponse(ctx) {
        const response = ctx.proxyToClientResponse;
        const write = response.write;
        const end = response.end;
        // The hook receives the real ServerResponse, including its backpressure and
        // callback semantics. Observe only bytes supplied while the hook owns it.
        let size = 0;
        let ending = false;
        const record = (value, encoding) => {
            if (ending ||
                (!Buffer.isBuffer(value) && !(value instanceof Uint8Array) && typeof value !== 'string'))
                return;
            const bytes = typeof value === 'string'
                ? Buffer.from(value, typeof encoding === 'string' ? encoding : 'utf8')
                : Buffer.from(value);
            size += bytes.length;
            ctx.cacheHandler?.onResponseData(bytes);
        };
        response.write = function (...args) {
            record(args[0], args[1]);
            return Reflect.apply(write, response, args);
        };
        response.end = function (...args) {
            record(args[0], args[1]);
            ending = true;
            return Reflect.apply(end, response, args);
        };
        try {
            if (!(await ctx.requestSession.didHandleInterceptResponse(ctx, ctx.clientToProxyRequest, response)))
                return false;
            ctx.responseHeaders ??= response.getHeaders();
            ctx.responseTime ??= Date.now();
            ctx.status ??= response.statusCode;
            ctx.statusMessage ??= response.statusMessage;
            ctx.responseBodySize = size;
            return true;
        }
        finally {
            response.write = write;
            response.end = end;
        }
    }
    static getRequestDetails(ctx) {
        const headers = {};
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