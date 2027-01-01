"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const InterceptorHandler_1 = __importDefault(require("./InterceptorHandler"));
const HeadersHandler_1 = __importDefault(require("./HeadersHandler"));
const MitmRequestContext_1 = __importDefault(require("../lib/MitmRequestContext"));
const abortUpstream_1 = __importDefault(require("../lib/abortUpstream"));
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
const { log } = (0, Logger_1.default)(module);
class BaseHttpHandler {
    constructor(request, isUpgrade, responseCache) {
        this.context = MitmRequestContext_1.default.create({ ...request, isUpgrade }, responseCache);
    }
    /** Resolves undefined when the request was intercepted, the session closed, or the request failed. */
    async createProxyToServerRequest() {
        const context = this.context;
        const session = context.requestSession;
        if (!session)
            return;
        try {
            // track request
            session.lookupSourceRedirect(this.context);
            session.emit('request', MitmRequestContext_1.default.toEmittedResource(this.context));
            if (session.isClosing) {
                context.setState(ResourceState_1.default.SessionClosed);
                return;
            }
            // need to determine resource type before blocking
            await HeadersHandler_1.default.determineResourceType(context);
            if (await InterceptorHandler_1.default.shouldIntercept(context)) {
                context.setState(ResourceState_1.default.Intercepted);
                log.info(`Http.RequestBlocked`, {
                    sessionId: session.sessionId,
                    url: context.url.href,
                });
                await context.browserHasRequested;
                session.emit('response', MitmRequestContext_1.default.toEmittedResource(this.context));
                // already wrote reply
                return;
            }
            // do one more check on the session before doing a connect
            if (session.isClosing) {
                context.setState(ResourceState_1.default.SessionClosed);
                return;
            }
            const request = await session.requestAgent.request(context);
            this.context.proxyToServerRequest = request;
            // The client may have disconnected while the connection was opening.
            if (!context.requestSession) {
                request.once('error', () => null);
                (0, abortUpstream_1.default)(context);
                return;
            }
            this.context.events.on(request, 'error', this.onError.bind(this, 'ProxyToServer.RequestError'));
            if (this.context.isServerHttp2) {
                const h2Request = request;
                this.bindHttp2ErrorListeners('ProxyToH2Server', h2Request, h2Request.session ?? null);
            }
            return this.context.proxyToServerRequest;
        }
        catch (err) {
            if (!context.requestSession)
                (0, abortUpstream_1.default)(context);
            else
                this.onError('ProxyToServer.RequestHandlerError', err);
        }
    }
    /**
     * Reads a request object from the context. cleanup() clears them, so work that is still running for a request
     * that already ended stops here (as a TypeError used to stop it).
     */
    live(key) {
        const value = this.context[key];
        if (value === null || value === undefined) {
            throw new Error(`Request is no longer active (no ${String(key)})`);
        }
        return value;
    }
    cleanup() {
        this.context.events.close('error');
        this.context.proxyToServerRequest = undefined;
        this.context.clientToProxyRequest = null;
        this.context.requestSession = undefined;
        this.context.proxyToClientResponse = undefined;
        this.context.proxyToServerMitmSocket = undefined;
        this.context.cacheHandler = null;
        this.context.browserHasRequested = undefined;
    }
    bindHttp2ErrorListeners(source, stream, session) {
        const events = this.context.events;
        if (!stream.listenerCount('error')) {
            events.on(stream, 'error', this.onError.bind(this, `${source}.Http2StreamError`));
        }
        events.once(stream, 'close', () => {
            const code = stream.rstCode;
            if (!code)
                return;
            this.onError(`${source}.Http2StreamError`, new Error(`Stream Closed ${code}`));
        });
        if (session && !session.listenerCount('error')) {
            events.on(session, 'error', this.onError.bind(this, `${source}.Http2SessionError`));
        }
    }
}
exports.default = BaseHttpHandler;
//# sourceMappingURL=BaseHttpHandler.js.map