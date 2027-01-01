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
const http = __importStar(require("http"));
const stream_1 = require("stream");
const BodyRecorder_1 = __importDefault(require("./BodyRecorder"));
const TimeoutError_1 = __importDefault(require("@stag-org/commons/interfaces/TimeoutError"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const HeadersHandler_1 = __importDefault(require("../handlers/HeadersHandler"));
const InterceptorHandler_1 = __importDefault(require("../handlers/InterceptorHandler"));
const abortUpstream_1 = __importDefault(require("./abortUpstream"));
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
const MitmRequestContext_1 = __importDefault(require("./MitmRequestContext"));
const Utils_1 = require("./Utils");
/**
 * Sends one request from Hero itself, with no browser behind it, through a session's MITM stack: the same
 * emulator hooks (headers, HTTP/2 settings), connection pool, DNS, upstream proxy and TLS ClientHello as the
 * session's browser requests. It does not follow redirects or handle cookies: the caller does.
 */
class DirectHttpRequest {
    constructor(requestSession, options) {
        this.requestSession = requestSession;
        this.options = options;
        this.isDone = false;
        this.released = false;
        this.timeoutMs = options.timeoutMs ?? DirectHttpRequest.defaultTimeoutMs;
        this.context = MitmRequestContext_1.default.createDirect({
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
    async send() {
        let timeout;
        const timeoutPromise = new Promise((_resolve, reject) => {
            timeout = setTimeout(() => reject(new TimeoutError_1.default(`Timeout waiting for a response to ${this.options.method} ${this.options.url.href}`)), this.timeoutMs).unref();
        });
        try {
            return await Promise.race([this.run(), timeoutPromise]);
        }
        catch (error) {
            this.context.requestCanceled = true;
            this.abort();
            this.context.setState(ResourceState_1.default.Error);
            throw error;
        }
        finally {
            this.isDone = true;
            clearTimeout(timeout);
            this.context.events.close();
        }
    }
    async run() {
        const ctx = this.context;
        const session = this.requestSession;
        if (session.isClosing)
            throw new IPendingWaitEvent_1.CanceledPromiseError('The session is closing');
        ctx.setState(ResourceState_1.default.InterceptHandler);
        const decision = await session.willInterceptRequest(ctx.url, ctx.resourceType, InterceptorHandler_1.default.getRequestDetails(ctx));
        if (decision) {
            ctx.didInterceptResource = true;
            if (typeof decision === 'object')
                ctx.blockedBy = decision.blockedBy;
            ctx.setState(ResourceState_1.default.Intercepted);
            const reason = ctx.blockedBy
                ? `(${ctx.blockedBy})`
                : '(blockedResourceUrls/blockedResourceTypes)';
            throw new Error(`The session blocks this url ${reason}: ${ctx.url.href}`);
        }
        if (this.isDone)
            throw new IPendingWaitEvent_1.CanceledPromiseError('Request timed out');
        const request = await session.requestAgent.request(ctx).catch(error => {
            // The timeout path may have run before socket assignment completed.
            if (this.isDone)
                this.abort();
            throw error;
        });
        ctx.proxyToServerRequest = request;
        if (this.isDone) {
            request.once('error', () => null);
            this.abort();
            throw new IPendingWaitEvent_1.CanceledPromiseError('Request timed out while connecting');
        }
        const responsePromise = new Promise((resolve, reject) => {
            // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
            ctx.events.once(request, 'response', (response, flags, rawHeaders) => resolve([response, flags, rawHeaders]));
            ctx.events.on(request, 'error', reject);
            if (ctx.isServerHttp2) {
                const stream = request;
                ctx.events.once(stream, 'close', () => reject(new Error(`HTTP/2 stream closed before a response (code ${stream.rstCode})`)));
            }
            if (ctx.proxyToServerMitmSocket) {
                ctx.events.once(ctx.proxyToServerMitmSocket, 'close', () => reject(new Error('Socket closed before a response was received')));
            }
        });
        // don't leave an unhandled rejection if writing the body fails first
        responsePromise.catch(() => null);
        await this.writeRequestBody(request);
        const [response, , rawHeaders] = await responsePromise;
        this.readResponseHead(response, rawHeaders);
        await session.willSendHttpResponse(ctx);
        const body = await this.readResponseBody();
        if (this.isDone)
            throw new IPendingWaitEvent_1.CanceledPromiseError('Request timed out');
        session.requestAgent.freeSocket(ctx);
        this.released = true;
        await session.didSendHttpResponse(ctx);
        ctx.setState(ResourceState_1.default.End);
        return { context: ctx, body };
    }
    async writeRequestBody(request) {
        const ctx = this.context;
        ctx.setState(ResourceState_1.default.WriteProxyToServerRequestBody);
        ctx.requestPostDataStream = stream_1.Readable.from(this.options.body?.length ? [this.options.body] : []);
        await this.requestSession.willSendHttpRequestBody(ctx);
        if (!(request instanceof http.ClientRequest)) {
            // the stream is created waiting for trailers (as for browser requests): end it without any
            const stream = request;
            ctx.events.once(stream, 'wantTrailers', () => stream.sendTrailers({}));
        }
        const data = new BodyRecorder_1.default(this.requestSession.maxRecordedBodyBytes);
        for await (const chunk of ctx.requestPostDataStream) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            if (this.isDone)
                throw new IPendingWaitEvent_1.CanceledPromiseError('Request timed out');
            data.add(buffer);
            request.write(buffer);
        }
        delete ctx.requestPostDataStream;
        await new Promise(resolve => request.end(resolve));
        if (data.isTooLarge)
            ctx.requestPostDataTooLargeToRecord = true;
        else if (data.body?.length)
            ctx.requestPostData = data.body;
    }
    readResponseHead(response, rawHeaders) {
        const ctx = this.context;
        ctx.setState(ResourceState_1.default.ServerToProxyOnResponse);
        ctx.responseTime = Date.now();
        if (response instanceof http.IncomingMessage) {
            ctx.status = response.statusCode;
            ctx.statusMessage = response.statusMessage;
            ctx.serverToProxyResponse = response;
            ctx.responseOriginalHeaders = (0, Utils_1.parseRawHeaders)(response.rawHeaders);
        }
        else {
            ctx.status = Number(response[':status']);
            ctx.serverToProxyResponse = ctx.proxyToServerRequest;
            ctx.responseOriginalHeaders = (0, Utils_1.parseRawHeaders)(rawHeaders ?? []);
        }
        ctx.originalStatus = ctx.status;
        if (ctx.status !== undefined)
            ctx.statusMessage ??= http.STATUS_CODES[ctx.status];
        ctx.responseHeaders = HeadersHandler_1.default.cleanResponseHeaders(ctx, ctx.responseOriginalHeaders);
        ctx.responseUrl = ctx.url.href;
        // NOTE: unlike browser requests, don't track redirects in the request session (it would make the browser's
        // next request to that url look like it came from a redirect)
        const redirectUrl = HeadersHandler_1.default.checkForRedirectResponseLocation(ctx);
        if (redirectUrl)
            ctx.redirectedToUrl = redirectUrl.href;
    }
    async readResponseBody() {
        const ctx = this.context;
        const response = ctx.serverToProxyResponse;
        if (!response)
            throw new Error('No response to read');
        ctx.setState(ResourceState_1.default.WriteProxyToClientResponseBody);
        if (!(response instanceof http.IncomingMessage)) {
            ctx.events.once(response, 'trailers', (headers) => {
                // node leaves no header undefined in a received header map
                ctx.responseTrailers = { ...headers };
            });
        }
        ctx.responseBodySize = 0;
        ctx.responseBodyStream = response;
        await this.requestSession.willSendHttpResponseBody(ctx);
        const chunks = [];
        // a hook can replace the body stream
        for await (const chunk of ctx.responseBodyStream ?? response) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            ctx.responseBodySize += buffer.length;
            chunks.push(buffer);
        }
        delete ctx.responseBodyStream;
        if (response instanceof http.IncomingMessage && response.rawTrailers?.length) {
            ctx.responseTrailers = (0, Utils_1.parseRawHeaders)(response.rawTrailers);
        }
        return Buffer.concat(chunks);
    }
    abort() {
        if (!this.released)
            (0, abortUpstream_1.default)(this.context);
    }
}
DirectHttpRequest.defaultTimeoutMs = 60e3;
exports.default = DirectHttpRequest;
//# sourceMappingURL=DirectHttpRequest.js.map