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
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const Logger_1 = __importStar(require("@stag-org/commons/lib/Logger"));
const http = __importStar(require("http"));
const stream_1 = require("stream");
const http2_1 = require("http2");
const unblocked_agent_mitm_socket_1 = require("@stag-org/unblocked-agent-mitm-socket");
const abortUpstream_1 = __importDefault(require("../lib/abortUpstream"));
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
const HttpResponseCache_1 = __importDefault(require("../lib/HttpResponseCache"));
const BodyRecorder_1 = __importDefault(require("../lib/BodyRecorder"));
const MitmRequestContext_1 = __importDefault(require("../lib/MitmRequestContext"));
const Utils_1 = require("../lib/Utils");
const BaseHttpHandler_1 = __importDefault(require("./BaseHttpHandler"));
const HeadersHandler_1 = __importDefault(require("./HeadersHandler"));
const { log } = (0, Logger_1.default)(module);
class HttpRequestHandler extends BaseHttpHandler_1.default {
    constructor(request) {
        super(request, false, HttpRequestHandler.responseCache);
        this.released = false;
        this.earlyResponse = false;
        this.context.setState(ResourceState_1.default.ClientToProxyRequest);
        // register error listeners first
        this.bindErrorListeners();
    }
    async onRequest() {
        try {
            const clientToProxyRequest = this.live('clientToProxyRequest');
            // The HTTP/2 compatibility wrapper already buffers until the first read.
            // Explicit pause() also stalls its underlying stream, including END_STREAM.
            if (!(clientToProxyRequest instanceof http2_1.Http2ServerRequest))
                clientToProxyRequest.pause();
            const proxyToServerRequest = await this.createProxyToServerRequest();
            if (!proxyToServerRequest) {
                clientToProxyRequest.resume();
                this.cleanup();
                return;
            }
            this.forwardEarlyHints(proxyToServerRequest);
            if (this.context.isServerHttp2) {
                this.context.events.once(proxyToServerRequest, 'trailers', headers => {
                    this.context.responseTrailers = headers;
                });
            }
            const responsePromise = new Promise(resolve => this.context.events.once(proxyToServerRequest, 'response', (r, flags, headers) => resolve([r, flags, headers])));
            // Keep the reader paused until the body hook and forwarding iterator are ready.
            const socketClosedPromise = this.live('proxyToServerMitmSocket').closedPromise.promise;
            // Upload completion is not a response. An origin may reject a body without reading it.
            const upload = this.writeRequest().then(() => responsePromise);
            const response = await Promise.race([responsePromise, socketClosedPromise, upload]);
            if (response instanceof Date)
                throw new Error('Socket closed before response received');
            this.earlyResponse = !proxyToServerRequest.writableEnded;
            await this.onResponse(...response);
        }
        catch (err) {
            this.onError('ClientToProxy.HandlerError', err);
        }
    }
    async onResponse(response, flags, rawHeaders) {
        const context = this.context;
        context.setState(ResourceState_1.default.ServerToProxyOnResponse);
        if (response instanceof http.IncomingMessage) {
            MitmRequestContext_1.default.readHttp1Response(context, response);
        }
        else {
            MitmRequestContext_1.default.readHttp2Response(context, context.proxyToServerRequest, response[':status'], rawHeaders ?? []);
        }
        // wait for MitmRequestContext to read this
        context.events.on(this.live('serverToProxyResponse'), 'error', this.onError.bind(this, 'ServerToProxy.ResponseError'));
        try {
            this.live('cacheHandler').onResponseHeaders();
        }
        catch (err) {
            return this.onError('ServerToProxy.ResponseHeadersHandlerError', err);
        }
        /////// WRITE CLIENT RESPONSE //////////////////
        if (!context.proxyToClientResponse) {
            log.warn('Error.NoProxyToClientResponse', {
                sessionId: context.requestSession?.sessionId ?? null,
            });
            context.setState(ResourceState_1.default.PrematurelyClosed);
            return;
        }
        await this.live('requestSession').willSendHttpResponse(context);
        try {
            this.writeResponseHead();
        }
        catch (err) {
            return this.onError('ServerToProxyToClient.WriteResponseHeadError', err);
        }
        try {
            await this.writeResponse();
        }
        catch (err) {
            return this.onError('ServerToProxyToClient.ReadWriteResponseError', err);
        }
        await this.live('requestSession').didSendHttpResponse(context);
        context.setState(ResourceState_1.default.End);
        this.cleanup();
    }
    onError(kind, error) {
        if (this.context.didFailIntercept)
            return;
        const isCanceled = error instanceof IPendingWaitEvent_1.CanceledPromiseError;
        const url = this.context.url.href;
        const { method, requestSession, proxyToClientResponse } = this.context;
        // already cleaned up
        if (!requestSession || !proxyToClientResponse)
            return;
        const sessionId = requestSession.sessionId;
        const resource = MitmRequestContext_1.default.toEmittedResource(this.context);
        if (!this.released)
            (0, abortUpstream_1.default)(this.context);
        this.context.setState(ResourceState_1.default.Error);
        requestSession.emit('http-error', {
            request: resource,
            error,
        });
        let status = 504;
        if (isCanceled) {
            status = 444;
        }
        if (!isCanceled &&
            !requestSession.isClosing &&
            !error[Logger_1.hasBeenLoggedSymbol]) {
            log.info(`MitmHttpRequest.${kind}`, {
                sessionId,
                request: `${method}: ${url}`,
                error,
            });
        }
        try {
            if (proxyToClientResponse.headersSent || error?.name === unblocked_agent_mitm_socket_1.CertificateError.name) {
                // Once headers are on the wire, ending normally would certify a truncated body.
                if (proxyToClientResponse.writableFinished)
                    return;
                // Chrome gets no response for a website whose certificate fails verification. Close the request without
                // one, so the page sees a network error (as in Chrome) instead of an HTTP status.
                const http2Stream = proxyToClientResponse.stream;
                if (http2Stream)
                    http2Stream.close(http2_1.constants.NGHTTP2_INTERNAL_ERROR);
                else
                    proxyToClientResponse.socket?.destroy();
            }
            else {
                proxyToClientResponse.sendDate = false;
                proxyToClientResponse.writeHead(status);
                const errorText = (requestSession.respondWithHttpErrorStacks ? error.stack : '') ?? '';
                proxyToClientResponse.end(errorText);
            }
        }
        catch {
            // The downstream connection is already gone.
        }
        finally {
            this.cleanup();
        }
    }
    /**
     * Passes a server's 103 Early Hints on to Chrome, which starts fetching the hinted resources before the final
     * response (over HTTP/2 and HTTP/3; Chrome ignores them on HTTP/1.1). Without this, a website could tell from its
     * logs that the hint was never acted on (#259).
     */
    forwardEarlyHints(proxyToServerRequest) {
        const events = this.context.events;
        if (proxyToServerRequest instanceof http.ClientRequest) {
            events.on(proxyToServerRequest, 'information', info => {
                if (info.statusCode === 103)
                    this.writeEarlyHints(info.headers);
            });
        }
        else {
            // an HTTP/2 stream emits 'headers' for each block of 1xx informational headers
            events.on(proxyToServerRequest, 'headers', headers => {
                if (Number(headers[':status']) === 103)
                    this.writeEarlyHints(headers);
            });
        }
    }
    writeEarlyHints(headers) {
        const response = this.context.proxyToClientResponse;
        if (!response || response.headersSent)
            return;
        const hints = {};
        for (const [name, value] of Object.entries(headers)) {
            if (name.startsWith(':') || value === undefined)
                continue;
            hints[name] = value;
        }
        // Node sends early hints only with a Link header, as they have no other use
        if (!hints.link)
            return;
        // IncomingMessage joins duplicate Link fields, but writeEarlyHints expects individual values.
        if (typeof hints.link === 'string') {
            const links = [];
            let start = 0;
            let quoted = false;
            for (let i = 0; i < hints.link.length; i++) {
                const char = hints.link[i];
                if (quoted && char === '\\')
                    i++;
                else if (char === '"')
                    quoted = !quoted;
                else if (char === ',' && !quoted && /^\s*</.test(hints.link.slice(i + 1))) {
                    links.push(hints.link.slice(start, i).trim());
                    start = i + 1;
                }
            }
            if (start)
                hints.link = [...links, hints.link.slice(start).trim()];
        }
        try {
            response.writeEarlyHints(hints);
        }
        catch (error) {
            log.info('MitmHttpRequest.EarlyHintsError', {
                sessionId: this.context.requestSession?.sessionId ?? null,
                url: this.context.url.href,
                error,
            });
        }
    }
    bindErrorListeners() {
        const { events } = this.context;
        const clientToProxyRequest = this.live('clientToProxyRequest');
        const proxyToClientResponse = this.live('proxyToClientResponse');
        events.on(proxyToClientResponse, 'close', () => {
            if (!proxyToClientResponse.writableFinished && !this.released)
                this.onError('DownstreamClosed', new IPendingWaitEvent_1.CanceledPromiseError('Client closed'));
        });
        events.on(clientToProxyRequest, 'error', this.onError.bind(this, 'ClientToProxy.RequestError'));
        events.on(proxyToClientResponse, 'error', this.onError.bind(this, 'ProxyToClient.ResponseError'));
        if (clientToProxyRequest instanceof http2_1.Http2ServerRequest) {
            const stream = clientToProxyRequest.stream;
            this.bindHttp2ErrorListeners('ClientToProxy', stream, stream.session ?? null);
        }
        if (proxyToClientResponse instanceof http2_1.Http2ServerResponse) {
            const stream = proxyToClientResponse.stream;
            this.bindHttp2ErrorListeners('ProxyToClient', stream, stream.session ?? null);
        }
    }
    async writeRequest() {
        this.context.setState(ResourceState_1.default.WriteProxyToServerRequestBody);
        const proxyToServerRequest = this.live('proxyToServerRequest');
        const clientToProxyRequest = this.live('clientToProxyRequest');
        const onWriteError = (error) => {
            if (error && !this.earlyResponse) {
                this.onError('ProxyToServer.WriteError', error);
            }
        };
        this.context.requestPostDataStream = clientToProxyRequest;
        await this.live('requestSession').willSendHttpRequestBody(this.context);
        const recorder = new BodyRecorder_1.default(this.live('requestSession').maxRecordedBodyBytes);
        // a hook can replace the stream
        for await (const chunk of this.live('requestPostDataStream')) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            recorder.add(buffer);
            // read the browser's body only as fast as the website takes it
            if (!proxyToServerRequest.write(buffer, onWriteError)) {
                await (0, Utils_1.waitForDrain)(proxyToServerRequest);
            }
        }
        delete this.context.requestPostDataStream;
        HeadersHandler_1.default.sendRequestTrailers(this.context);
        await new Promise(resolve => proxyToServerRequest.end(() => resolve()));
        if (recorder.isTooLarge) {
            this.context.requestPostDataTooLargeToRecord = true;
            log.info('MitmHttpRequest.PostDataTooLargeToRecord', {
                sessionId: this.context.requestSession?.sessionId ?? null,
                url: this.context.url.href,
                maxRecordedBodyBytes: this.context.requestSession?.maxRecordedBodyBytes,
            });
        }
        else {
            this.context.requestPostData = recorder.body ?? undefined;
        }
    }
    writeResponseHead() {
        const context = this.context;
        const proxyToClientResponse = this.live('proxyToClientResponse');
        const requestSession = this.live('requestSession');
        if (context.status === undefined)
            throw new Error('No response status to write');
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
            }
            catch (error) {
                log.info(`MitmHttpRequest.writeResponseHeadError`, {
                    sessionId: requestSession.sessionId,
                    request: `${context.method}: ${context.url.href}`,
                    error,
                    header: [key, value],
                });
            }
        }
        if (context.statusMessage &&
            context.status === context.originalStatus &&
            !('stream' in proxyToClientResponse)) {
            proxyToClientResponse.statusMessage = context.statusMessage;
        }
        proxyToClientResponse.writeHead(proxyToClientResponse.statusCode);
        if (proxyToClientResponse instanceof http.ServerResponse)
            proxyToClientResponse.flushHeaders();
    }
    async writeResponse() {
        const context = this.context;
        const serverToProxyResponse = this.live('serverToProxyResponse');
        const proxyToClientResponse = this.live('proxyToClientResponse');
        context.setState(ResourceState_1.default.WriteProxyToClientResponseBody);
        context.responseBodySize = 0;
        const cached = this.live('cacheHandler').cacheData;
        if (cached)
            serverToProxyResponse.resume();
        // Let response hooks and the per-session recorder see the delivered bytes.
        context.responseBodyStream = cached
            ? stream_1.Readable.from([Buffer.from(cached)])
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
            context.responseTrailers = (0, Utils_1.parseRawHeaders)(serverToProxyResponse.rawTrailers);
        }
        if (context.responseTrailers) {
            proxyToClientResponse.addTrailers(context.responseTrailers);
        }
        await this.finishResponse();
        // The reuse probe can receive a complete response before writeRequest
        // starts. Retire the lease only if the upload is still incomplete now.
        if (this.earlyResponse && !context.proxyToServerRequest?.writableFinished)
            (0, abortUpstream_1.default)(context);
        else
            this.live('requestSession').requestAgent.freeSocket(context);
        this.released = true;
        this.live('cacheHandler').onResponseEnd();
        // wait for browser request id before resolving
        await context.browserHasRequested;
        this.live('requestSession').emit('response', MitmRequestContext_1.default.toEmittedResource(context));
    }
    /**
     * Resolves once the browser can take more, so the website's body is read only as fast as the browser reads it.
     */
    async safeWriteToClient(data) {
        if (!data || this.isClientConnectionDestroyed())
            return;
        const proxyToClientResponse = this.live('proxyToClientResponse');
        // both response types are writable streams
        const response = proxyToClientResponse;
        const canWriteMore = response.write(data, error => {
            if (error && !this.isClientConnectionDestroyed())
                this.onError('ServerToProxy.WriteResponseError', error);
        });
        if (canWriteMore || this.isClientConnectionDestroyed())
            return;
        // an HTTP/2 response drains and closes with its stream
        await (0, Utils_1.waitForDrain)(proxyToClientResponse.stream ?? response);
    }
    async finishResponse() {
        const response = this.live('proxyToClientResponse');
        if (this.isClientConnectionDestroyed() || response.writableFinished)
            return;
        await new Promise((resolve, reject) => {
            const done = (error) => {
                response.off('finish', done);
                response.off('close', done);
                response.off('error', done);
                if (error)
                    reject(error);
                else
                    resolve();
            };
            response.once('finish', done);
            response.once('close', done);
            response.once('error', done);
            try {
                response.end();
            }
            catch (error) {
                done(error);
            }
        });
    }
    isClientConnectionDestroyed() {
        const proxyToClientResponse = this.context.proxyToClientResponse;
        if (!proxyToClientResponse)
            return true;
        return !!(proxyToClientResponse.destroyed ||
            proxyToClientResponse.stream?.destroyed ||
            proxyToClientResponse.socket?.destroyed ||
            proxyToClientResponse.connection?.destroyed);
    }
    static async onRequest(request) {
        const handler = new HttpRequestHandler(request);
        await handler.onRequest();
    }
}
HttpRequestHandler.responseCache = new HttpResponseCache_1.default();
exports.default = HttpRequestHandler;
//# sourceMappingURL=HttpRequestHandler.js.map