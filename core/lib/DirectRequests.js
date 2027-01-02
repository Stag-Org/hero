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
exports.getAcceptLanguage = getAcceptLanguage;
exports.getFetchSite = getFetchSite;
exports.getSameSiteContext = getSameSiteContext;
exports.getReferer = getReferer;
exports.decodeBody = decodeBody;
const url_1 = require("url");
const zlib = __importStar(require("zlib"));
const util_1 = require("util");
const tough_cookie_1 = require("tough-cookie");
const TimeoutError_1 = __importDefault(require("@stag-org/commons/interfaces/TimeoutError"));
const DirectHttpRequest_1 = __importDefault(require("@stag-org/unblocked-agent-mitm/lib/DirectHttpRequest"));
const MitmRequestContext_1 = __importDefault(require("@stag-org/unblocked-agent-mitm/lib/MitmRequestContext"));
const DirectRequestCookies_1 = require("./DirectRequestCookies");
const maxRedirects = 20;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
/**
 * `hero.request()`: HTTP requests that Core sends with the session's identity and no tab. They go through the
 * session's MITM stack (DirectHttpRequest): the emulator's TLS ClientHello, HTTP/2 settings and header order, the
 * session's DNS, connection pool and upstream proxy. This class adds what Chrome would add around them: the
 * request headers of a navigation or a fetch(), cookies (shared with the browser both ways), redirects, and
 * decoding the body. Each request is recorded as a session resource.
 */
class DirectRequests {
    constructor(session) {
        this.session = session;
    }
    get cookies() {
        if (!this.cookieStore) {
            if (this.session.browserContext) {
                this.cookieStore = new DirectRequestCookies_1.BrowserCookieStore(this.session.browserContext);
            }
            else {
                this.cookieStore = new DirectRequestCookies_1.MemoryCookieStore(this.session.userProfile?.cookies);
            }
        }
        return this.cookieStore;
    }
    async request(url, init = {}) {
        const requestedUrl = new url_1.URL(url);
        assertHttpUrl(requestedUrl);
        const mode = init.mode ?? 'navigate';
        if (mode !== 'navigate' && mode !== 'fetch') {
            throw new Error(`Unknown request mode "${mode}" (use navigate or fetch)`);
        }
        const timeoutMs = init.timeoutMs ?? DirectHttpRequest_1.default.defaultTimeoutMs;
        const deadline = Date.now() + timeoutMs;
        const referrer = init.referrer ? new url_1.URL(init.referrer) : null;
        // a fetch() comes from a page. Without a referrer, act as a page on the requested origin.
        const initiatorOrigin = referrer?.origin ?? (mode === 'fetch' ? requestedUrl.origin : null);
        let method = (init.method ?? 'GET').toUpperCase();
        let body = toBuffer(init.body);
        let userHeaders = { ...(init.headers ?? {}) };
        let currentUrl = requestedUrl;
        const urlChain = [];
        const redirectChain = [];
        for (let hop = 0;; hop += 1) {
            urlChain.push(currentUrl);
            const remainingMs = deadline - Date.now();
            if (remainingMs <= 0) {
                throw new TimeoutError_1.default(`Timeout waiting for a response to ${method} ${requestedUrl.href}`);
            }
            const fetchSite = getFetchSite(mode, initiatorOrigin, urlChain);
            const sameSiteContext = getSameSiteContext(mode, method, initiatorOrigin, urlChain);
            const cookie = await this.cookies.getCookieHeader(currentUrl, sameSiteContext);
            const headers = this.buildHeaders({
                mode,
                method,
                url: currentUrl,
                referrer,
                initiatorOrigin,
                fetchSite,
                cookie,
                body,
                userHeaders,
            });
            const startTime = Date.now();
            const direct = new DirectHttpRequest_1.default(this.session.mitmRequestSession, {
                url: currentUrl,
                method,
                headers,
                http2OnlyHeaders: { priority: mode === 'navigate' ? 'u=0, i' : 'u=1, i' },
                body,
                resourceType: mode === 'navigate' ? 'Document' : 'Fetch',
                originType: fetchSite,
                hasUserGesture: mode === 'navigate',
                isUserNavigation: mode === 'navigate',
                documentUrl: referrer?.href,
                isFromRedirect: hop > 0,
                previousUrl: hop > 0 ? urlChain[hop - 1].href : undefined,
                timeoutMs: remainingMs,
            });
            direct.context.hasDefaultNavigationAccept =
                mode === 'navigate' && lowerCaseKeys(userHeaders).accept === undefined;
            let response;
            try {
                response = await direct.send();
            }
            catch (error) {
                this.record(direct.context, undefined, error, startTime);
                throw error;
            }
            const { context } = response;
            const { status } = context;
            const responseHeaders = context.responseHeaders ?? {};
            if (status === undefined) {
                throw new Error(`No response status for ${method} ${currentUrl.href}`);
            }
            const setCookies = getHeaderValues(responseHeaders, 'set-cookie');
            if (setCookies.length) {
                // A top-level navigation can set cookies even when the outgoing
                // cross-site POST could not send them. Fetch keeps its site restrictions.
                await this.cookies.storeSetCookies(currentUrl, setCookies, mode === 'navigate' ? 'strict' : sameSiteContext);
            }
            this.record(context, response.body, undefined, startTime);
            const location = context.redirectedToUrl;
            if (init.redirect !== 'manual' &&
                redirectStatuses.has(status) &&
                location &&
                hop < maxRedirects) {
                redirectChain.push(currentUrl.href);
                const nextUrl = new url_1.URL(location);
                assertHttpUrl(nextUrl);
                // like fetch: credentials the caller set don't follow a redirect to another origin
                if (nextUrl.origin !== currentUrl.origin) {
                    userHeaders = withoutHeaders(userHeaders, [
                        'authorization',
                        'cookie',
                        'proxy-authorization',
                    ]);
                }
                // like fetch: 303, and 301/302 for a POST, continue as a GET without a body
                if ((status === 303 && method !== 'HEAD') ||
                    ((status === 301 || status === 302) && method === 'POST')) {
                    method = 'GET';
                    body = undefined;
                    userHeaders = withoutHeaders(userHeaders, [
                        'content-type',
                        'content-length',
                        'content-encoding',
                        'content-language',
                        'content-location',
                    ]);
                }
                currentUrl = nextUrl;
                continue;
            }
            if (redirectStatuses.has(status) &&
                location &&
                hop >= maxRedirects &&
                init.redirect !== 'manual') {
                throw new Error(`Too many redirects (over ${maxRedirects}) requesting ${requestedUrl.href}`);
            }
            return {
                id: context.id,
                requestedUrl: requestedUrl.href,
                url: currentUrl.href,
                redirectChain,
                status,
                statusText: context.statusMessage ?? '',
                headers: responseHeaders,
                body: await decodeBody(response.body, responseHeaders),
                protocol: context.isServerHttp2 ? 'h2' : 'http/1.1',
                remoteAddress: context.remoteAddress,
            };
        }
    }
    /**
     * The headers Chrome would send, in its HTTP/1.1 order and spelling. The emulator's hooks put them in the
     * recorded order for the request type and protocol, and fill in the user agent, client hints and the accept
     * and accept-encoding defaults.
     */
    buildHeaders(options) {
        const { mode, method, url, referrer, initiatorOrigin, fetchSite, cookie, body } = options;
        const profile = this.session.emulationProfile;
        const userHeaders = lowerCaseKeys(options.userHeaders);
        const hasBody = body !== undefined || !['GET', 'HEAD'].includes(method);
        const headers = {
            Host: url.host,
            Connection: 'keep-alive',
        };
        if (hasBody)
            headers['Content-Length'] = String(body?.length ?? 0);
        // Chrome sends the user-agent client hints to secure origins. The browser emulator fills in the session's values
        // and puts them where Chrome does; it doesn't add headers a request lacks (#258).
        const sendsClientHints = isPotentiallyTrustworthy(url);
        if (sendsClientHints && mode === 'navigate') {
            headers['sec-ch-ua'] = '';
            headers['sec-ch-ua-mobile'] = '?0';
            headers['sec-ch-ua-platform'] = '';
        }
        if (mode === 'navigate')
            headers['Upgrade-Insecure-Requests'] = '1';
        const userAgent = profile.userAgentOption?.string;
        if (!userAgent)
            throw new Error('The session has no user agent to send.');
        if (sendsClientHints && mode !== 'navigate')
            headers['sec-ch-ua-platform'] = '';
        headers['User-Agent'] = userAgent;
        if (sendsClientHints && mode !== 'navigate') {
            headers['sec-ch-ua'] = '';
            headers['sec-ch-ua-mobile'] = '?0';
        }
        if (hasBody) {
            headers['Content-Type'] =
                userHeaders['content-type'] ?? (body?.length ? 'text/plain;charset=UTF-8' : undefined);
        }
        // a navigation's Accept is the one the emulated Chrome sends: the browser emulator replaces this with it
        headers.Accept = userHeaders.accept ?? (mode === 'fetch' ? '*/*' : navigationAccept);
        // Origin: on cross-origin cors requests and on every request that isn't a GET or HEAD
        const isCrossOrigin = initiatorOrigin && initiatorOrigin !== url.origin;
        if (initiatorOrigin && (hasBody || (mode === 'fetch' && isCrossOrigin))) {
            headers.Origin = initiatorOrigin;
        }
        else if (hasBody && mode === 'navigate') {
            headers.Origin = 'null';
        }
        headers['Sec-Fetch-Site'] = fetchSite;
        headers['Sec-Fetch-Mode'] = mode === 'navigate' ? 'navigate' : 'cors';
        if (mode === 'navigate')
            headers['Sec-Fetch-User'] = '?1';
        headers['Sec-Fetch-Dest'] = mode === 'navigate' ? 'document' : 'empty';
        const referer = getReferer(referrer, url);
        if (referer)
            headers.Referer = referer;
        headers['Accept-Encoding'] = 'gzip, deflate, br, zstd';
        headers['Accept-Language'] = getAcceptLanguage(profile.locale);
        if (cookie)
            headers.Cookie = cookie;
        // the caller's own headers replace Hero's of the same name, keeping Hero's position
        const reserved = new Set([
            'host',
            'connection',
            'user-agent',
            'content-length',
            'cookie',
            'priority',
        ]);
        const byLowerName = new Map(Object.keys(headers).map(x => [x.toLowerCase(), x]));
        for (const [name, value] of Object.entries(options.userHeaders)) {
            const lower = name.toLowerCase();
            if (reserved.has(lower) || lower.startsWith('sec-'))
                continue;
            const existing = byLowerName.get(lower);
            if (existing)
                headers[existing] = value;
            else
                headers[name] = value;
        }
        for (const [key, value] of Object.entries(headers)) {
            if (value === undefined || value === null)
                delete headers[key];
        }
        return headers;
    }
    record(context, body, error, startTime) {
        const session = this.session;
        if (!session.db || !context)
            return;
        const event = MitmRequestContext_1.default.toEmittedResource(context);
        const meta = {
            id: context.id,
            tabId: undefined,
            frameId: undefined,
            url: context.url.href,
            type: context.resourceType,
            documentUrl: context.documentUrl,
            isRedirect: !!context.redirectedToUrl,
            receivedAtCommandId: session.commands?.lastId,
            request: {
                url: context.url.href,
                method: context.method,
                headers: context.requestHeaders,
                timestamp: context.requestTime ?? startTime,
                postDataTooLargeToRecord: context.requestPostDataTooLargeToRecord,
            },
        };
        if (context.status) {
            meta.response = {
                ...event.response,
                url: context.url.href,
            };
        }
        if (body && body.length > session.mitmRequestSession.maxRecordedBodyBytes) {
            if (meta.response)
                meta.response.bodyTooLargeToRecord = true;
            body = undefined;
        }
        session.db.resources.insert(undefined, meta, context.requestPostData, body, event, error);
    }
}
/** A response body that decodes (gzip, deflate, br, zstd) to more bytes than this fails the request. */
DirectRequests.maxDecodedBodyBytes = 100 * 1024 * 1024;
exports.default = DirectRequests;
/** Accept-Language as Chrome writes it for a language list: "de-DE,fr" -> "de-DE,fr;q=0.9". */
function getAcceptLanguage(locale) {
    const languages = (locale || 'en-US')
        .split(',')
        .map(x => x.split(';')[0].trim())
        .filter(Boolean);
    let q = 10;
    return languages
        .map((language, index) => {
        if (index === 0)
            return language;
        if (q > 1)
            q -= 1;
        return `${language};q=0.${q}`;
    })
        .join(',');
}
/** Sec-Fetch-Site: the least related origin of the redirect chain, compared to the initiator. */
function getFetchSite(mode, initiatorOrigin, urlChain) {
    // a navigation the user started (typed url) stays "none" through redirects. A fetch always has an initiator.
    if (!initiatorOrigin)
        return 'none';
    const initiator = new url_1.URL(initiatorOrigin);
    let value = 'same-origin';
    for (const url of urlChain) {
        if (url.origin === initiator.origin)
            continue;
        if (isSameSite(initiator, url))
            value = 'same-site';
        else
            return 'cross-site';
    }
    return value;
}
/** Which SameSite cookies Chrome sends: strict on same-site requests, lax on cross-site GET navigations. */
function getSameSiteContext(mode, method, initiatorOrigin, urlChain) {
    if (!initiatorOrigin) {
        if (mode === 'navigate')
            return 'strict';
    }
    const initiator = new url_1.URL(initiatorOrigin ?? urlChain[0].origin);
    const isSameSiteChain = urlChain.every(url => isSameSite(initiator, url));
    if (isSameSiteChain)
        return 'strict';
    if (mode === 'navigate' && ['GET', 'HEAD'].includes(method))
        return 'lax';
    return 'none';
}
/** Referer under Chrome's default policy (strict-origin-when-cross-origin). */
function getReferer(referrer, url) {
    if (!referrer || (referrer.protocol !== 'http:' && referrer.protocol !== 'https:'))
        return;
    if (referrer.protocol === 'https:' && url.protocol === 'http:')
        return;
    if (referrer.origin === url.origin) {
        const full = new url_1.URL(referrer.href);
        full.hash = '';
        full.username = '';
        full.password = '';
        return full.href;
    }
    return `${referrer.origin}/`;
}
const navigationAccept = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7';
// https, or a local host (Chrome treats both as secure contexts)
function isPotentiallyTrustworthy(url) {
    if (url.protocol === 'https:' || url.protocol === 'wss:')
        return true;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    return (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host.startsWith('127.'));
}
function isSameSite(a, b) {
    if (a.protocol !== b.protocol)
        return false;
    return registrableDomain(a.hostname) === registrableDomain(b.hostname);
}
function registrableDomain(hostname) {
    const host = hostname.replace(/^\[|\]$/g, '');
    return (0, tough_cookie_1.getPublicSuffix)(host, { allowSpecialUseDomain: true, ignoreError: true }) ?? host;
}
function getHeaderValues(headers, name) {
    const values = [];
    for (const [key, value] of Object.entries(headers ?? {})) {
        if (key.toLowerCase() !== name)
            continue;
        if (Array.isArray(value))
            values.push(...value);
        else if (value !== undefined && value !== null)
            values.push(String(value));
    }
    return values;
}
function lowerCaseKeys(headers) {
    const result = {};
    for (const [key, value] of Object.entries(headers))
        result[key.toLowerCase()] = value;
    return result;
}
function withoutHeaders(headers, names) {
    const result = {};
    for (const [key, value] of Object.entries(headers)) {
        if (!names.includes(key.toLowerCase()))
            result[key] = value;
    }
    return result;
}
function assertHttpUrl(url) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(`hero.request only supports http and https urls (${url.protocol})`);
    }
}
function toBuffer(body) {
    if (body === undefined || body === null)
        return undefined;
    if (Buffer.isBuffer(body))
        return body;
    if (body instanceof Uint8Array)
        return Buffer.from(body);
    return Buffer.from(String(body), 'utf8');
}
const gunzip = (0, util_1.promisify)(zlib.gunzip);
const inflate = (0, util_1.promisify)(zlib.inflate);
const inflateRaw = (0, util_1.promisify)(zlib.inflateRaw);
const brotliDecompress = (0, util_1.promisify)(zlib.brotliDecompress);
const zstdDecompress = zlib.zstdDecompress
    ? (0, util_1.promisify)(zlib.zstdDecompress)
    : null;
/** Undo Content-Encoding (applied in order, so undone in reverse). */
async function decodeBody(body, headers, maxBytes = DirectRequests.maxDecodedBodyBytes) {
    if (!body?.length)
        return body ?? Buffer.alloc(0);
    const encodings = getHeaderValues(headers, 'content-encoding')
        .join(',')
        .split(',')
        .map(x => x.trim().toLowerCase())
        .filter(x => x && x !== 'identity');
    const options = { maxOutputLength: maxBytes };
    let decoded = body;
    try {
        for (const encoding of encodings.reverse()) {
            if (encoding === 'gzip' || encoding === 'x-gzip') {
                decoded = await gunzip(decoded, { ...options, finishFlush: zlib.constants.Z_SYNC_FLUSH });
            }
            else if (encoding === 'deflate') {
                // servers send both zlib-wrapped and raw deflate. Chrome accepts both.
                decoded = await inflate(decoded, options).catch(error => {
                    if (error.code === 'ERR_BUFFER_TOO_LARGE')
                        throw error;
                    return inflateRaw(decoded, options);
                });
            }
            else if (encoding === 'br') {
                decoded = await brotliDecompress(decoded, options);
            }
            else if (encoding === 'zstd') {
                if (!zstdDecompress) {
                    throw new Error('The response is zstd-encoded, which needs Node.js 22.15 or newer to decode.');
                }
                decoded = await zstdDecompress(decoded, options);
            }
            else {
                throw new Error(`Unknown Content-Encoding "${encoding}"`);
            }
        }
    }
    catch (error) {
        if (error.code !== 'ERR_BUFFER_TOO_LARGE')
            throw error;
        throw new Error(`The response body decodes to more than ${maxBytes} bytes (DirectRequests.maxDecodedBodyBytes).`);
    }
    return decoded;
}
//# sourceMappingURL=DirectRequests.js.map