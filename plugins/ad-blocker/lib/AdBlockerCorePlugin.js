"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const url_1 = require("url");
const CorePlugin_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/CorePlugin"));
const envUtils_1 = require("@stag-org/commons/lib/envUtils");
const FilterLists_1 = require("./FilterLists");
const { name: pluginId } = require('../package.json');
const unknownCrossSiteUrl = 'https://first-party.invalid/';
const typesBySecFetchDest = {
    iframe: 'sub_frame',
    frame: 'sub_frame',
    'nested-document': 'sub_frame',
    script: 'script',
    worker: 'script',
    sharedworker: 'script',
    serviceworker: 'script',
    style: 'stylesheet',
    xslt: 'stylesheet',
    image: 'image',
    font: 'font',
    audio: 'media',
    video: 'media',
    track: 'media',
    object: 'object',
    embed: 'object',
    empty: 'xmlhttprequest',
    report: 'csp_report',
};
const typesByResourceType = {
    Document: 'sub_frame',
    Stylesheet: 'stylesheet',
    Image: 'image',
    Ico: 'image',
    Media: 'media',
    TextTrack: 'media',
    Font: 'font',
    Script: 'script',
    XHR: 'xmlhttprequest',
    Fetch: 'xmlhttprequest',
    EventSource: 'xmlhttprequest',
    Preflight: 'xmlhttprequest',
    Websocket: 'websocket',
    Ping: 'ping',
    CSPViolationReport: 'csp_report',
};
class AdBlockerCorePlugin extends CorePlugin_1.default {
    constructor(createOptions) {
        super(createOptions);
        /** How many requests this session blocked. */
        this.blockedCount = 0;
        // The preliminary and final interception checks share this request's URL object.
        this.countedRequests = new WeakSet();
        const options = AdBlockerCorePlugin.getOptions(this.sessionSummary, createOptions.customConfig);
        const lists = options.lists?.length ? options.lists : FilterLists_1.defaultLists;
        const dataDir = createOptions.dataDir ??
            // a non-empty path always parses
            (0, envUtils_1.parseEnvPath)(process.env.ULX_DATA_DIR ?? '<TMP>/.ulixee');
        this.engine = (0, FilterLists_1.loadEngine)(dataDir, lists);
        (0, FilterLists_1.refreshIfStale)(dataDir, lists, AdBlockerCorePlugin.refreshHours, error => this.logger.warn('AdBlocker.RefreshListsError', { error }));
        this.allow = (options.allow ?? []).map(x => (typeof x === 'string' ? stringToRegex(x) : x));
        this.request = require('@ghostery/adblocker').Request;
    }
    shouldInterceptRequest(url, resourceType, details) {
        // No request yet (eg, while a CONNECT is set up): nothing to match against the first party.
        if (!details?.headers)
            return false;
        const socket = url.protocol === 'ws:' || url.protocol === 'wss:';
        if (!socket && url.protocol !== 'http:' && url.protocol !== 'https:')
            return false;
        const headers = details.headers;
        const fetchDest = header(headers, 'sec-fetch-dest');
        const fetchMode = header(headers, 'sec-fetch-mode');
        // never block the page itself
        if (fetchDest === 'document' || (!fetchDest && fetchMode === 'navigate'))
            return false;
        if (fetchDest === 'empty' && !resourceType && !socket)
            return false;
        if (!fetchDest && !socket) {
            // Chrome sends no Sec-Fetch-* headers to plain-http origins. Without a type the request could be the page
            // itself, so wait: Hero asks again once the browser has told it the type.
            if (!resourceType)
                return false;
            // a document without Sec-Fetch-Dest could be the main frame or an iframe: leave both alone
            if (resourceType === 'Document')
                return false;
        }
        const href = url.href;
        if (this.allow.some(x => (x.global || x.sticky ? new RegExp(x).test(href) : x.test(href))))
            return false;
        const specificType = socket ? 'websocket' : resourceType === 'Ping' ? 'ping' : undefined;
        const type = specificType ??
            (fetchDest ? typesBySecFetchDest[fetchDest] : undefined) ??
            (resourceType ? typesByResourceType[resourceType] : undefined) ??
            'other';
        const fetchSite = header(headers, 'sec-fetch-site');
        let sourceUrl = details.documentUrl && /^https?:/.test(details.documentUrl)
            ? details.documentUrl
            : firstPartyUrl(headers);
        if (!details.documentUrl &&
            fetchSite === 'cross-site' &&
            sourceUrl &&
            url_1.URL.canParse(sourceUrl) &&
            new url_1.URL(sourceUrl).hostname === url.hostname)
            sourceUrl = unknownCrossSiteUrl;
        if (!sourceUrl && (fetchSite === 'same-origin' || fetchSite === 'same-site')) {
            sourceUrl = url.origin;
        }
        // the page is cross-site but hid its address (Referrer-Policy: no-referrer): a third party of an unknown site
        if (!sourceUrl && fetchSite === 'cross-site')
            sourceUrl = unknownCrossSiteUrl;
        const request = this.request.fromRawDetails({ url: href, sourceUrl: sourceUrl ?? '', type });
        const { match, filter } = this.engine.match(request);
        if (!match)
            return false;
        if (!this.countedRequests.has(url)) {
            this.countedRequests.add(url);
            this.blockedCount += 1;
        }
        return { blockedBy: filter?.rawLine ?? filter?.toString() ?? pluginId, failRequest: true };
    }
    static shouldActivate(_profile, sessionSummary, customConfig) {
        return !!customConfig || !!sessionSummary?.options?.blockAds;
    }
    static getOptions(sessionSummary, customConfig) {
        const blockAds = sessionSummary?.options?.blockAds;
        return {
            ...(typeof customConfig === 'object' ? customConfig : {}),
            ...(typeof blockAds === 'object' ? blockAds : {}),
        };
    }
}
AdBlockerCorePlugin.id = pluginId;
/**
 * Download the lists again when they are older than this many hours (in the background, when a session that
 * blocks ads starts). Defaults to never: Core then makes no request of its own. Env: ULX_AD_BLOCK_REFRESH_HOURS.
 */
AdBlockerCorePlugin.refreshHours = (0, envUtils_1.parseEnvInt)(process.env.ULX_AD_BLOCK_REFRESH_HOURS) ?? 0;
exports.default = AdBlockerCorePlugin;
function header(headers, name) {
    const value = headers[name];
    if (Array.isArray(value))
        return value[0];
    return value ?? undefined;
}
/** The page that made the request, as far as the request shows it. */
function firstPartyUrl(headers) {
    for (const name of ['referer', 'origin']) {
        const value = header(headers, name);
        if (value && value !== 'null' && /^https?:/.test(value))
            return value;
    }
}
function stringToRegex(str) {
    const escaped = str.replace(/[-[/\]{}()+?.,\\^$|#\s]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(escaped);
}
//# sourceMappingURL=AdBlockerCorePlugin.js.map