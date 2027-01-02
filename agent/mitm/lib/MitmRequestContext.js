"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const OriginType_1 = require("@stag-org/unblocked-specification/agent/net/OriginType");
const tough_cookie_1 = require("tough-cookie");
const url_1 = require("url");
const CacheHandler_1 = __importDefault(require("../handlers/CacheHandler"));
const HeadersHandler_1 = __importDefault(require("../handlers/HeadersHandler"));
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
const Utils_1 = require("./Utils");
class MitmRequestContext {
    static createFromResourceRequest(resourceLoadDetails) {
        // resourceLoadDetails.id, when it has the key, wins
        const defaults = { id: this.nextId() };
        return {
            ...defaults,
            ...resourceLoadDetails,
            requestOriginalHeaders: Object.freeze({ ...resourceLoadDetails.requestHeaders }),
            didInterceptResource: !!resourceLoadDetails.browserBlockedReason,
            cacheHandler: null,
            clientToProxyRequest: null,
            stateChanges: new Map([[ResourceState_1.default.End, new Date()]]),
            setState() { },
        };
    }
    static create(params, responseCache) {
        const { isSSL, proxyToClientResponse, clientToProxyRequest, requestSession, isUpgrade } = params;
        const protocol = isUpgrade ? 'ws' : 'http';
        const expectedProtocol = `${protocol}${isSSL ? 's' : ''}:`;
        // node always sets url and method on a request it received
        const requestUrl = clientToProxyRequest.url;
        let url;
        if (requestUrl.startsWith('http://') ||
            requestUrl.startsWith('https://') ||
            requestUrl.startsWith('ws://') ||
            requestUrl.startsWith('wss://')) {
            url = new url_1.URL(requestUrl);
        }
        else {
            let providedHost = (clientToProxyRequest.headers.host ??
                clientToProxyRequest.headers[':authority'] ??
                '');
            if (providedHost.endsWith('/'))
                providedHost = providedHost.slice(0, -1);
            if (providedHost.startsWith('http://') ||
                providedHost.startsWith('https://') ||
                providedHost.startsWith('ws://') ||
                providedHost.startsWith('wss://')) {
                providedHost = providedHost.split('://').slice(1).join('://');
            }
            // build urls in two steps because URL constructor will bomb on valid WHATWG urls with path
            url = new url_1.URL(`${expectedProtocol}//${providedHost}${requestUrl}`);
        }
        if (url.protocol !== expectedProtocol) {
            url.protocol = expectedProtocol;
        }
        const state = new Map();
        const requestHeaders = (0, Utils_1.parseRawHeaders)(clientToProxyRequest.rawHeaders);
        const ctx = {
            id: this.nextId(),
            isSSL,
            isUpgrade,
            isServerHttp2: false,
            isHttp2Push: false,
            method: clientToProxyRequest.method,
            url,
            requestSession,
            requestHeaders,
            requestOriginalHeaders: Object.freeze((0, Utils_1.parseRawHeaders)(clientToProxyRequest.rawHeaders)),
            clientToProxyRequest,
            proxyToClientResponse,
            requestTime: Date.now(),
            protocol: clientToProxyRequest.socket?.alpnProtocol || 'http/1.1',
            documentUrl: clientToProxyRequest.headers.origin,
            originType: this.getOriginType(url, requestHeaders),
            didInterceptResource: false,
            cacheHandler: null,
            stateChanges: state,
            setState(stateStep) {
                state.set(stateStep, new Date());
                requestSession.emit('resource-state', { context: ctx, state: stateStep });
            },
            events: new EventSubscriber_1.default(),
        };
        if (protocol === 'ws') {
            ctx.resourceType = 'Websocket';
        }
        ctx.cacheHandler = new CacheHandler_1.default(responseCache, ctx);
        requestSession.browserRequestMatcher?.onInitialize(ctx);
        return ctx;
    }
    /**
     * A request that Hero sends itself, with no browser behind it (see DirectHttpRequest). It goes through the same
     * hooks, connection pool and sockets as a browser request.
     */
    static createDirect(params) {
        const { requestSession, url, requestHeaders } = params;
        const state = new Map();
        const ctx = {
            ...params,
            id: this.nextId(),
            isSSL: url.protocol === 'https:',
            isUpgrade: false,
            isServerHttp2: false,
            isHttp2Push: false,
            requestOriginalHeaders: Object.freeze({ ...requestHeaders }),
            clientToProxyRequest: null,
            requestTime: Date.now(),
            protocol: 'http/1.1',
            didInterceptResource: false,
            cacheHandler: null,
            stateChanges: state,
            setState(stateStep) {
                state.set(stateStep, new Date());
                requestSession?.emit('resource-state', { context: ctx, state: stateStep });
            },
            events: new EventSubscriber_1.default(),
        };
        // no shared response cache: a direct request never answers from a cache entry the browser would not have
        ctx.cacheHandler = new CacheHandler_1.default(null, ctx);
        return ctx;
    }
    static createFromHttp2Push(parentContext, rawHeaders) {
        const requestHeaders = (0, Utils_1.parseRawHeaders)(rawHeaders);
        const url = new url_1.URL(`${parentContext.url.protocol}//${requestHeaders[':authority']}${requestHeaders[':path']}`);
        const state = new Map();
        const { requestSession } = parentContext;
        const ctx = {
            id: this.nextId(),
            url,
            method: requestHeaders[':method'],
            isServerHttp2: parentContext.isServerHttp2,
            requestSession,
            protocol: parentContext.protocol,
            remoteAddress: parentContext.remoteAddress,
            localAddress: parentContext.localAddress,
            originType: parentContext.originType,
            isUpgrade: false,
            isSSL: parentContext.isSSL,
            hasUserGesture: parentContext.hasUserGesture,
            isHttp2Push: true,
            requestOriginalHeaders: (0, Utils_1.parseRawHeaders)(rawHeaders),
            requestHeaders,
            clientToProxyRequest: null,
            requestTime: Date.now(),
            didInterceptResource: false,
            cacheHandler: null,
            stateChanges: state,
            setState(stateStep) {
                state.set(stateStep, new Date());
                requestSession?.emit('resource-state', { context: ctx, state: stateStep });
            },
            events: new EventSubscriber_1.default(),
        };
        ctx.cacheHandler = new CacheHandler_1.default(parentContext.cacheHandler?.responseCache ?? null, ctx);
        return ctx;
    }
    /**
     * Fields of the request and response are unset until that step happens (eg, no response yet when the request is
     * emitted), so the emitted shapes carry undefined values.
     */
    static toEmittedResource(ctx) {
        const request = {
            url: ctx.url?.href,
            headers: ctx.requestHeaders,
            method: ctx.method,
            timestamp: ctx.requestTime,
        };
        if (ctx.requestPostDataTooLargeToRecord)
            request.postDataTooLargeToRecord = true;
        const response = {
            url: ctx.responseUrl,
            statusCode: ctx.cacheHandler?.shouldServeCachedData
                ? ctx.status
                : (ctx.originalStatus ?? ctx.status),
            statusMessage: ctx.statusMessage,
            headers: ctx.responseHeaders,
            trailers: ctx.responseTrailers,
            timestamp: ctx.responseTime,
            browserServedFromCache: ctx.browserServedFromCache,
            browserLoadFailure: ctx.browserLoadFailure,
            browserLoadedTime: ctx.browserLoadedTime,
            remoteAddress: ctx.remoteAddress,
            bodyBytes: ctx.responseBodySize,
        };
        if (ctx.cacheHandler?.bodyTooLargeToRecord)
            response.bodyTooLargeToRecord = true;
        return {
            id: ctx.id,
            browserRequestId: ctx.browserRequestId,
            url: ctx.url,
            frameId: ctx.browserFrameId,
            request,
            response,
            postData: ctx.requestPostData,
            documentUrl: ctx.documentUrl,
            redirectedToUrl: ctx.redirectedToUrl,
            wasCached: ctx.cacheHandler?.shouldServeCachedData ?? false,
            wasIntercepted: ctx.didInterceptResource,
            resourceType: ctx.resourceType,
            body: ctx.cacheHandler?.buffer,
            localAddress: ctx.localAddress,
            dnsResolvedIp: ctx.dnsResolvedIp,
            originalHeaders: ctx.requestOriginalHeaders,
            responseOriginalHeaders: ctx.responseOriginalHeaders,
            socketId: ctx.proxyToServerMitmSocket?.id,
            protocol: ctx.protocol,
            serverAlpn: ctx.proxyToServerMitmSocket?.alpn,
            executionMillis: (ctx.responseTime ?? Date.now()) - ctx.requestTime,
            isHttp2Push: ctx.isHttp2Push,
            browserBlockedReason: ctx.browserBlockedReason,
            browserCanceled: ctx.browserCanceled,
            blockedBy: ctx.blockedBy,
        };
    }
    static assignMitmSocket(ctx, mitmSocket) {
        ctx.proxyToServerMitmSocket = mitmSocket;
        ctx.dnsResolvedIp = mitmSocket.dnsResolvedIp;
        ctx.isServerHttp2 = mitmSocket.isHttp2();
        if (!ctx.clientToProxyRequest && !ctx.isHttp2Push)
            ctx.protocol = ctx.isServerHttp2 ? 'h2' : 'http/1.1';
        ctx.localAddress = mitmSocket.localAddress;
        ctx.remoteAddress = mitmSocket.remoteAddress;
    }
    static getOriginType(url, headers) {
        const site = HeadersHandler_1.default.getRequestHeader({ requestHeaders: headers }, 'sec-fetch-site');
        if (site && (0, OriginType_1.isOriginType)(site))
            return site;
        const origin = (headers.Origin ??
            headers.origin ??
            headers.Referer ??
            headers.referer);
        if (!origin)
            return 'none';
        try {
            const source = new url_1.URL(origin);
            const destination = new url_1.URL(url.href);
            for (const endpoint of [source, destination]) {
                if (endpoint.protocol === 'ws:')
                    endpoint.protocol = 'http:';
                if (endpoint.protocol === 'wss:')
                    endpoint.protocol = 'https:';
            }
            if (source.origin === 'null' || destination.origin === 'null')
                return 'cross-site';
            if (source.origin === destination.origin)
                return 'same-origin';
            const domain = (host) => (0, tough_cookie_1.getPublicSuffix)(host, { allowSpecialUseDomain: true, ignoreError: true }) ?? host;
            return source.protocol === destination.protocol &&
                domain(source.hostname) === domain(destination.hostname)
                ? 'same-site'
                : 'cross-site';
        }
        catch {
            return 'cross-site';
        }
    }
    static readHttp1Response(ctx, response) {
        ctx.status = response.statusCode;
        ctx.originalStatus = response.statusCode;
        ctx.statusMessage = response.statusMessage;
        ctx.responseUrl = response.url;
        ctx.responseTime = Date.now();
        ctx.serverToProxyResponse = response;
        ctx.responseOriginalHeaders = (0, Utils_1.parseRawHeaders)(response.rawHeaders);
        ctx.responseHeaders = HeadersHandler_1.default.cleanResponseHeaders(ctx, ctx.responseOriginalHeaders);
        const redirectUrl = HeadersHandler_1.default.checkForRedirectResponseLocation(ctx);
        if (redirectUrl) {
            ctx.redirectedToUrl = redirectUrl.href;
            ctx.responseUrl = ctx.redirectedToUrl;
            ctx.requestSession?.trackResourceRedirects(ctx);
        }
    }
    static readHttp2Response(ctx, response, statusCode, rawHeaders) {
        const headers = (0, Utils_1.parseRawHeaders)(rawHeaders);
        ctx.status = statusCode;
        ctx.originalStatus = statusCode;
        ctx.responseTime = Date.now();
        ctx.serverToProxyResponse = response;
        ctx.responseOriginalHeaders = headers;
        ctx.responseHeaders = HeadersHandler_1.default.cleanResponseHeaders(ctx, headers);
        const redirectUrl = HeadersHandler_1.default.checkForRedirectResponseLocation(ctx);
        if (redirectUrl) {
            ctx.redirectedToUrl = redirectUrl.href;
            ctx.responseUrl = ctx.redirectedToUrl;
            ctx.requestSession?.trackResourceRedirects(ctx);
        }
    }
    static nextId() {
        this.contextIdCounter += 1;
        if (!Number.isSafeInteger(this.contextIdCounter))
            this.contextIdCounter = 1;
        return this.contextIdCounter;
    }
}
MitmRequestContext.contextIdCounter = 0;
exports.default = MitmRequestContext;
//# sourceMappingURL=MitmRequestContext.js.map