"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stringToRegex = stringToRegex;
const crypto_1 = require("crypto");
const utils_1 = require("@stag-org/commons/lib/utils");
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const url_1 = require("url");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const MitmRequestAgent_1 = __importDefault(require("../lib/MitmRequestAgent"));
const Dns_1 = require("../lib/Dns");
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
const env_1 = __importDefault(require("../env"));
class RequestSession extends eventUtils_1.TypedEventEmitter {
    constructor(sessionId, hooks, logger, upstreamProxyUrl, upstreamProxyUseSystemDns, allowInsecureCertificates) {
        super();
        this.sessionId = sessionId;
        this.upstreamProxyUrl = upstreamProxyUrl;
        this.upstreamProxyUseSystemDns = upstreamProxyUseSystemDns;
        this.allowInsecureCertificates = allowInsecureCertificates;
        this.websocketBrowserResourceIds = {};
        this.isClosing = false;
        this.interceptorHandlers = [];
        this.redirectsByRedirectedUrl = {};
        this.respondWithHttpErrorStacks = true;
        /**
         * The most bytes of a request or response body that this session's records keep (ULX_MITM_MAX_RECORDED_BODY_BYTES,
         * 32 MiB by default). A larger body still reaches the browser or the website, but none of it is kept: its resource
         * has no body, and is marked bodyTooLargeToRecord (postDataTooLargeToRecord for a request body).
         */
        this.maxRecordedBodyBytes = env_1.default.maxRecordedBodyBytes;
        this.hooks = [];
        // what a client presents to the MITM proxy to use this session (see getProxyCredentials)
        this.proxyPassword = (0, crypto_1.randomBytes)(16).toString('hex');
        this.events = new EventSubscriber_1.default();
        this.logger = logger.createChild(module);
        if (hooks)
            this.hook(hooks);
        this.requestAgent = new MitmRequestAgent_1.default(this);
        this.dns = new Dns_1.Dns(this);
    }
    hook(hooks) {
        this.hooks.push(hooks);
    }
    previousRedirect(resource) {
        const key = resource.url.href.split('#', 1)[0];
        const entries = this.redirectsByRedirectedUrl[key];
        if (!entries)
            return;
        let latest;
        for (const entry of entries) {
            if (entry.responseTime === undefined)
                continue;
            const age = resource.requestTime - entry.responseTime;
            if (age >= 0 && age < 5000 && entry.responseTime >= (latest?.responseTime ?? 0))
                latest = entry;
        }
        return latest;
    }
    lookupSourceRedirect(resource) {
        const redirect = this.previousRedirect(resource);
        resource.isFromRedirect = !!redirect;
        if (redirect) {
            resource.previousUrl = redirect.url;
            resource.firstRedirectingUrl = redirect.redirectChain.at(-1) ?? redirect.url;
        }
    }
    trackResourceRedirects(resource) {
        if (!resource.redirectedToUrl)
            return;
        // Resolve the predecessor before inserting a potential self-redirect.
        const previous = this.previousRedirect(resource);
        const key = resource.redirectedToUrl.split('#', 1)[0];
        const history = (this.redirectsByRedirectedUrl[key] ??= []);
        history.push({
            url: resource.url.href,
            responseTime: resource.responseTime,
            redirectChain: previous ? [previous.url, ...previous.redirectChain] : [],
        });
    }
    // NOTE: must change names from plugin callbacks or it will loop back here
    async willSendHttpRequestBody(context) {
        for (const hook of this.hooks) {
            await hook.beforeHttpRequestBody?.(context);
        }
    }
    async willSendHttpResponse(context) {
        context.setState(ResourceState_1.default.EmulationWillSendResponse);
        if (context.resourceType === 'Document' && context.status === 200) {
            for (const hook of this.hooks) {
                await hook.websiteHasFirstPartyInteraction?.(context.url);
            }
        }
        for (const hook of this.hooks) {
            await hook.beforeHttpResponse?.(context);
        }
    }
    async willSendHttpResponseBody(context) {
        for (const hook of this.hooks) {
            await hook.beforeHttpResponseBody?.(context);
        }
    }
    async didSendHttpResponse(context) {
        for (const hook of this.hooks) {
            await hook.afterHttpResponse?.(context);
        }
    }
    /** The IP to connect to, the host itself, or null when every cached record for it expired. */
    async lookupDns(host) {
        if (this.dns && !this.isClosing) {
            try {
                return await this.dns.lookupIp(host);
            }
            catch (error) {
                this.logger.info('DnsLookup.Error', {
                    error,
                });
                // if fails, pass through to returning host untouched
            }
        }
        return Promise.resolve(host);
    }
    getProxyCredentials() {
        return `ulixee:${this.proxyPassword}`;
    }
    close() {
        if (this.isClosing)
            return;
        const logid = this.logger.stats('MitmRequestSession.Closing');
        this.isClosing = true;
        const errors = [];
        this.events.close();
        this.browserRequestMatcher?.cancelPending();
        this.browserRequestMatcher = undefined;
        try {
            this.requestAgent.close();
        }
        catch (err) {
            errors.push(err);
        }
        try {
            this.dns.close();
        }
        catch (err) {
            errors.push(err);
        }
        this.logger.stats('MitmRequestSession.Closed', { parentLogId: logid, errors });
        setImmediate(() => {
            this.emit('close');
            this.removeAllListeners();
        });
    }
    async willInterceptRequest(url, resourceType, request) {
        for (const hook of this.hooks) {
            const decision = await hook.shouldInterceptRequest?.(url, resourceType, request);
            if (decision)
                return decision;
        }
        for (const handler of this.interceptorHandlers) {
            if (matchesType(handler.types, resourceType, url))
                return true;
            if (!handler.urls)
                continue;
            if (!handler.hasParsed) {
                handler.urls = handler.urls.map(x => {
                    if (typeof x === 'string')
                        return stringToRegex(x);
                    return x;
                });
                handler.hasParsed = true;
            }
            for (const blockedUrlFragment of handler.urls) {
                if (url.href.match(blockedUrlFragment)) {
                    return true;
                }
            }
        }
        return false;
    }
    async didHandleInterceptResponse(ctx, request, response) {
        const url = ctx.url.href;
        for (const hook of this.hooks) {
            if (await hook.handleInterceptedRequest?.(ctx.url, ctx.resourceType, request, response)) {
                return true;
            }
        }
        for (const handler of this.interceptorHandlers) {
            const resourceType = ctx.resourceType;
            const isMatch = matchesType(handler.types, resourceType, ctx.url) || handler.urls?.some(x => url.match(x));
            if (isMatch &&
                handler.handlerFn &&
                (await handler.handlerFn(ctx.url, ctx.resourceType, request, response))) {
                return true;
            }
        }
        return false;
    }
    /////// / BROWSER HOOKS ///////////////////////////////////////////////////////////////////////////////////////////////
    onNewPage(page) {
        this.events.on(page, 'websocket-handshake', this.registerWebsocketHeaders.bind(this));
        this.events.on(page, 'navigation-response', this.recordDocumentUserActivity.bind(this));
        return Promise.resolve();
    }
    async recordDocumentUserActivity(event) {
        for (const hook of this.hooks) {
            try {
                await hook.websiteHasFirstPartyInteraction?.(new url_1.URL(event.url));
            }
            catch (error) {
                // Navigation notifications have no awaiting caller.
                this.logger.warn('DocumentUserActivity.failed', { error });
            }
        }
    }
    /////// Websockets ///////////////////////////////////////////////////////////
    getWebsocketUpgradeRequestId(headers) {
        const key = this.getWebsocketHeadersKey(headers);
        this.websocketBrowserResourceIds[key] ??= (0, utils_1.createPromise)(30e3);
        return this.websocketBrowserResourceIds[key].promise;
    }
    registerWebsocketHeaders(message) {
        const key = this.getWebsocketHeadersKey(message.headers);
        this.websocketBrowserResourceIds[key] ??= (0, utils_1.createPromise)();
        this.websocketBrowserResourceIds[key].resolve(message.browserRequestId);
    }
    getWebsocketHeadersKey(headers) {
        let websocketKey;
        let host;
        for (const key of Object.keys(headers)) {
            const lowerKey = key.toLowerCase();
            if (lowerKey === 'sec-websocket-key')
                websocketKey = headers[key];
            if (lowerKey === 'host')
                host = headers[key];
        }
        return [host, websocketKey].join(',');
    }
    static sendNeedsAuth(socket) {
        socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n' +
            'Proxy-Authenticate: Basic realm="agent"\r\n\r\n');
    }
}
exports.default = RequestSession;
function stringToRegex(str) {
    // every * is a wildcard (leading, mid-path or trailing); everything else matches literally (#195)
    const escaped = str.replace(/[-[/\]{}()*+?.,\\^$|#\s]/g, '\\$&').replace(/\\\*/g, '.*');
    return new RegExp(escaped);
}
function matchesType(types, type, url) {
    if (!types)
        return false;
    if (type && types.includes(type))
        return true;
    // Chrome reports favicons as Image or Other. Preserve the original type for other hooks.
    return (types.includes('Ico') &&
        (!type || type === 'Image' || type === 'Other') &&
        /\.ico$/i.test(url.pathname));
}
//# sourceMappingURL=RequestSession.js.map