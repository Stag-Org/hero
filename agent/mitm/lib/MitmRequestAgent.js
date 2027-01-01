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
const unblocked_agent_mitm_socket_1 = __importDefault(require("@stag-org/unblocked-agent-mitm-socket"));
const http2 = __importStar(require("http2"));
const https = __importStar(require("https"));
const http = __importStar(require("http"));
const net_1 = require("net");
const MitmSocketSession_1 = __importDefault(require("@stag-org/unblocked-agent-mitm-socket/lib/MitmSocketSession"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const MitmRequestContext_1 = __importDefault(require("./MitmRequestContext"));
const Utils_1 = require("./Utils");
const HeadersHandler_1 = __importDefault(require("../handlers/HeadersHandler"));
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
const SocketPool_1 = __importDefault(require("./SocketPool"));
const Http2PushPromiseHandler_1 = __importDefault(require("../handlers/Http2PushPromiseHandler"));
const Http2SessionBinding_1 = __importDefault(require("./Http2SessionBinding"));
const env_1 = __importDefault(require("../env"));
class MitmRequestAgent {
    constructor(session) {
        this.isClosed = false;
        this.pushParents = new WeakMap();
        this.events = new EventSubscriber_1.default();
        this.socketPoolByOrigin = new Map();
        this.socketPoolByResolvedHost = new Map();
        this.session = session;
        this.logger = session.logger.createChild(module);
        const tcpSettings = {};
        const tlsSettings = {};
        for (const hook of session.hooks)
            hook.onTcpConfiguration?.(tcpSettings);
        for (const hook of session.hooks)
            hook.onTlsConfiguration?.(tlsSettings);
        this.rejectUnauthorized = shouldVerifyCertificates(session);
        if (!this.rejectUnauthorized) {
            this.logger.warn('MitmRequestAgent.CertificateVerificationDisabled', {
                message: 'Website certificates are not verified in this session. Invalid, expired and self-signed certificates will be accepted.',
                allowInsecureCertificates: session.allowInsecureCertificates,
                ULX_MITM_ALLOW_INSECURE: env_1.default.allowInsecure,
            });
        }
        this.socketSession = new MitmSocketSession_1.default(session.logger, {
            rejectUnauthorized: this.rejectUnauthorized,
            clientHelloId: tlsSettings?.tlsClientHelloId,
            tcpTtl: tcpSettings?.tcpTtl,
            tcpWindowSize: tcpSettings?.tcpWindowSize,
            debug: env_1.default.isDebug,
            userAgent: tlsSettings.proxyUseragent,
        });
        this.maxConnectionsPerOrigin =
            tlsSettings?.socketsPerOrigin ?? MitmRequestAgent.defaultMaxConnectionsPerOrigin;
    }
    async request(ctx) {
        const url = ctx.url;
        const requestSettings = {
            method: ctx.method,
            path: (0, Utils_1.requestPath)(url),
            host: url.hostname,
            port: url.port || (ctx.isSSL ? 443 : 80),
            headers: ctx.requestHeaders,
            rejectUnauthorized: this.rejectUnauthorized,
            // @ts-ignore
            insecureHTTPParser: true, // if we don't include this setting, invalid characters in http requests will blow up responses
        };
        await this.assignSocket(ctx, requestSettings);
        this.checkActive(ctx);
        ctx.cacheHandler?.onRequest();
        ctx.setState(ResourceState_1.default.BeforeSendRequest);
        if (ctx.isServerHttp2) {
            // NOTE: must come after connect to know if http2
            for (const hook of this.session.hooks) {
                await hook.beforeHttpRequest?.(ctx);
            }
            HeadersHandler_1.default.prepareRequestHeadersForHttp2(ctx);
            if (!ctx.clientToProxyRequest) {
                // a direct request: send cookie crumbs as separate fields, as Chrome does over HTTP/2 (RFC 9113 8.2.3)
                splitCookieCrumbs(ctx.requestHeaders);
                Object.assign(ctx.requestHeaders, ctx.http2OnlyRequestHeaders ?? {});
            }
            return this.http2Request(ctx);
        }
        if (!ctx.requestHeaders.host && !ctx.requestHeaders.Host) {
            ctx.requestHeaders.Host = ctx.url.host;
        }
        HeadersHandler_1.default.cleanProxyHeaders(ctx);
        for (const hook of this.session.hooks) {
            await hook.beforeHttpRequest?.(ctx);
        }
        requestSettings.headers = ctx.requestHeaders;
        return this.http1Request(ctx, requestSettings);
    }
    checkActive(ctx) {
        if (this.isClosed || this.session.isClosing || ctx.requestCanceled)
            throw new IPendingWaitEvent_1.CanceledPromiseError('Request canceled before dispatch');
    }
    freeSocket(ctx) {
        if (ctx.isUpgrade || ctx.isServerHttp2 || this.session.isClosing) {
            return;
        }
        const headers = ctx.responseOriginalHeaders;
        let isCloseRequested = false;
        if (headers) {
            if (headers.Connection === 'close' || headers.connection === 'close') {
                isCloseRequested = true;
            }
        }
        const socket = ctx.proxyToServerMitmSocket;
        if (!socket)
            return;
        if (!socket.isReusable() || isCloseRequested) {
            return socket.close();
        }
        socket.isReused = true;
        const pool = this.getSocketPoolByOrigin(ctx.url.origin);
        pool.freeSocket(socket);
    }
    close() {
        if (this.isClosed)
            return;
        this.isClosed = true;
        try {
            this.socketSession.close();
        }
        catch {
            // don't need to log closing sessions
        }
        for (const pool of this.socketPoolByOrigin.values()) {
            pool.close();
        }
        this.socketPoolByOrigin.clear();
        this.socketPoolByResolvedHost.clear();
        this.events.close('error');
    }
    async isHostAlpnH2(hostname, port) {
        const pool = this.getSocketPoolByOrigin(`${hostname}:${port}`);
        const options = { host: hostname, port, isSsl: true, keepAlive: true, servername: hostname };
        return await pool.isHttp2(false, this.createSocketConnection.bind(this, options));
    }
    async createSocketConnection(options, timeoutMillis = 10e3) {
        if (this.isClosed)
            throw new IPendingWaitEvent_1.CanceledPromiseError('The request session closed');
        const session = this.session;
        const dnsLookupTime = new Date();
        const ipIfNeeded = await session.lookupDns(options.host);
        if (this.isClosed || session.isClosing)
            throw new IPendingWaitEvent_1.CanceledPromiseError('The request session closed');
        const mitmSocket = new unblocked_agent_mitm_socket_1.default(session.sessionId, session.logger, {
            host: ipIfNeeded || options.host,
            port: String(options.port),
            isSsl: options.isSsl,
            servername: options.servername || options.host,
            keepAlive: options.keepAlive,
            isWebsocket: options.isWebsocket,
            keylogPath: env_1.default.sslKeylogFile,
            debug: options.debug ?? env_1.default.isDebug,
        });
        mitmSocket.dnsResolvedIp = ipIfNeeded && (0, net_1.isIP)(ipIfNeeded) ? ipIfNeeded : undefined;
        mitmSocket.dnsLookupTime = dnsLookupTime;
        this.events.on(mitmSocket, 'connect', () => session.emit('socket-connect', { socket: mitmSocket }));
        if (session.upstreamProxyUrl) {
            mitmSocket.setProxyUrl(session.upstreamProxyUrl);
        }
        try {
            await mitmSocket.connect(this.socketSession, timeoutMillis);
            if (this.isClosed || session.isClosing)
                throw new IPendingWaitEvent_1.CanceledPromiseError('The request session closed');
        }
        catch (error) {
            mitmSocket.close();
            throw error;
        }
        if (options.isWebsocket) {
            mitmSocket.socket?.setNoDelay(true);
            mitmSocket.socket?.setTimeout(0);
        }
        return mitmSocket;
    }
    async assignSocket(ctx, options) {
        ctx.setState(ResourceState_1.default.GetSocket);
        const pool = this.getSocketPoolByOrigin(ctx.url.origin);
        options.isSsl = ctx.isSSL;
        options.keepAlive = !(options.headers.connection ?? options.headers.Connection)?.match(/close/i);
        options.isWebsocket = ctx.isUpgrade;
        const mitmSocket = await pool.getSocket(options.isWebsocket, this.createSocketConnection.bind(this, options, ctx.connectTimeoutMillis));
        MitmRequestContext_1.default.assignMitmSocket(ctx, mitmSocket);
        return mitmSocket;
    }
    /**
     * Whether a connection opened for one host can carry requests for `hostname`. Its certificate must be valid
     * for that host. If the certificate names are unknown, the connection is only shared when certificates aren't
     * being verified.
     */
    canShareConnection(mitmSocket, hostname) {
        if (!mitmSocket)
            return false;
        if (mitmSocket.serverName && mitmSocket.serverName === hostname)
            return true;
        const isValid = mitmSocket.isCertificateValidFor(hostname);
        if (isValid === undefined)
            return !this.rejectUnauthorized;
        return isValid;
    }
    getSocketPoolByOrigin(origin) {
        let lookup = origin.split('://').pop() ?? origin;
        if (!lookup.includes(':') && origin.includes('://')) {
            const isSecure = origin.startsWith('wss://') || origin.startsWith('https://');
            if (isSecure)
                lookup += ':443';
            else
                lookup += ':80';
        }
        let pool = this.socketPoolByOrigin.get(lookup);
        if (!pool) {
            pool = new SocketPool_1.default(lookup, this.maxConnectionsPerOrigin, this.session);
            this.socketPoolByOrigin.set(lookup, pool);
        }
        return pool;
    }
    async http1Request(ctx, requestSettings) {
        this.checkActive(ctx);
        const httpModule = ctx.isSSL ? https : http;
        ctx.setState(ResourceState_1.default.CreateProxyToServerRequest);
        let didHaveFlushErrors = false;
        const mitmSocket = ctx.proxyToServerMitmSocket;
        if (!mitmSocket)
            throw new Error('No socket assigned to the request');
        mitmSocket.receivedEOF = false;
        const request = httpModule.request({
            ...requestSettings,
            createConnection: () => mitmSocket.socket,
            // no agent: the request uses the socket from createConnection
            agent: undefined,
        });
        request.on('error', error => {
            this.logger.info(`MitmHttpRequest.Http1SendRequestError`, {
                request: requestSettings,
                error,
            });
        });
        const flushListener = this.events.once(request, 'error', error => {
            if (error.code === 'ECONNRESET') {
                didHaveFlushErrors = true;
            }
        });
        let responseCallbackArgs = null;
        let upgradeCallbackArgs = null;
        request.once('response', (...args) => {
            responseCallbackArgs = args;
        });
        request.once('upgrade', (...args) => {
            upgradeCallbackArgs = args;
        });
        // we have to rebroadcast because this function is async, so the handlers can register late
        const rebroadcastMissedEvent = (event, handler) => {
            if (event === 'response' && responseCallbackArgs) {
                handler(...responseCallbackArgs);
                responseCallbackArgs = null;
            }
            if (event === 'upgrade' && upgradeCallbackArgs) {
                handler(...upgradeCallbackArgs);
                upgradeCallbackArgs = null;
            }
            // hand off to another fn
            if (event === 'error')
                this.events.off(flushListener);
            return request;
        };
        const originalOn = request.on.bind(request);
        const originalOnce = request.once.bind(request);
        request.on = function onOverride(event, handler) {
            originalOn(event, handler);
            return rebroadcastMissedEvent(event, handler);
        };
        request.once = function onOverride(event, handler) {
            originalOnce(event, handler);
            return rebroadcastMissedEvent(event, handler);
        };
        // if re-using, we need to make sure the connection can still be written to by probing it
        if (mitmSocket.isReused) {
            if (!request.headersSent)
                request.flushHeaders();
            // give this 100 ms to flush (go is on a wait timer right now)
            await new Promise(resolve => setTimeout(resolve, 100));
            // A server that answers at once and then closes the connection (Connection: close) has already handled
            // the request: sending it again on a new socket would make the website see it twice.
            const hasAnswer = responseCallbackArgs !== null || upgradeCallbackArgs !== null;
            if (!hasAnswer && (didHaveFlushErrors || mitmSocket.isClosing || mitmSocket.receivedEOF)) {
                mitmSocket.close();
                await this.assignSocket(ctx, requestSettings);
                return this.http1Request(ctx, requestSettings);
            }
        }
        return request;
    }
    /////// ////////// Http2 helpers //////////////////////////////////////////////////////////////////
    async http2Request(ctx) {
        this.checkActive(ctx);
        const client = await this.createHttp2Session(ctx);
        this.checkActive(ctx);
        ctx.setState(ResourceState_1.default.CreateProxyToServerRequest);
        // Node ignores priority options since 24.2 and 22.23 (DEP0194). The MITM socket adds Chrome's stream priority
        // to each HEADERS frame instead, from the request's `priority` header (mitm-socket/go/h2_priority.go, #47).
        const request = client.request(ctx.requestHeaders, {
            waitForTrailers: true,
            ...(ctx.method === 'DELETE' ? { endStream: false } : {}),
        });
        const active = this.pushParents.get(client) ?? new Set();
        this.pushParents.set(client, active);
        active.add(ctx);
        request.once('close', () => active.delete(ctx));
        return request;
    }
    async createHttp2Session(ctx) {
        const origin = ctx.url.origin;
        const originSocketPool = this.getSocketPoolByOrigin(origin);
        const existing = originSocketPool.getHttp2Session();
        const reuse = (reusedSocket, reusedClient) => {
            const previous = ctx.proxyToServerMitmSocket;
            if (previous !== reusedSocket) {
                MitmRequestContext_1.default.assignMitmSocket(ctx, reusedSocket);
                if (previous && !originSocketPool.hasSession(previous))
                    previous.close();
            }
            return reusedClient;
        };
        if (existing)
            return reuse(existing.mitmSocket, existing.client);
        if (ctx.dnsResolvedIp) {
            // Like Chrome, send requests for another host on an open HTTP/2 connection to the same IP address,
            // but only if that connection's certificate is valid for this host.
            const port = ctx.url.port || (ctx.isSSL ? 443 : 80);
            const resolvedHost = `${ctx.dnsResolvedIp}:${port}`;
            const sharedPool = this.socketPoolByResolvedHost.get(resolvedHost);
            if (!sharedPool) {
                this.socketPoolByResolvedHost.set(resolvedHost, originSocketPool);
            }
            else if (sharedPool !== originSocketPool) {
                const shared = sharedPool.getHttp2Session();
                if (shared && this.canShareConnection(shared.mitmSocket, ctx.url.hostname)) {
                    return reuse(shared.mitmSocket, shared.client);
                }
            }
        }
        const clientToProxyH2Session = ctx.clientToProxyRequest?.stream
            ?.session;
        ctx.setState(ResourceState_1.default.CreateH2Session);
        const settings = {
            settings: clientToProxyH2Session?.remoteSettings,
            localWindowSize: clientToProxyH2Session?.state.localWindowSize,
        };
        for (const hook of this.session.hooks) {
            await hook.onHttp2SessionConnect?.(ctx, settings);
        }
        const mitmSocket = ctx.proxyToServerMitmSocket;
        const socket = mitmSocket?.socket;
        if (!mitmSocket || !socket)
            throw new Error('No socket assigned to the request');
        const connectPromise = new Resolvable_1.default();
        const proxyToServerH2Client = http2.connect(origin, {
            settings: settings.settings,
            createConnection: () => socket,
        }, async (remoteSession) => {
            if ('setLocalWindowSize' in remoteSession && settings.localWindowSize) {
                // @ts-ignore
                remoteSession.setLocalWindowSize(settings.localWindowSize);
                await new Promise(setImmediate);
            }
            connectPromise.resolve();
        });
        // a connect that fails must fail the request, not leave it waiting forever (#213)
        const onConnectError = (error) => connectPromise.reject(error, true);
        const onConnectClose = () => connectPromise.reject(new Error('The HTTP/2 connection closed before it was ready'), true);
        proxyToServerH2Client.once('error', onConnectError);
        proxyToServerH2Client.once('close', onConnectClose);
        const binding = new Http2SessionBinding_1.default(clientToProxyH2Session, proxyToServerH2Client, this.events, this.session.logger, {
            origin,
        });
        this.events.on(proxyToServerH2Client, 'stream', async (stream, headers, flags, rawHeaders) => {
            // Node emits pushes on the connection without exposing the parent id.
            // Refuse ambiguous pushes instead of attaching them to another client.
            const parents = this.pushParents.get(proxyToServerH2Client);
            const parent = parents?.size === 1 ? parents.values().next().value : undefined;
            if (!parent?.clientToProxyRequest) {
                stream.close(http2.constants.NGHTTP2_REFUSED_STREAM);
                return;
            }
            try {
                const pushPromise = new Http2PushPromiseHandler_1.default(parent, stream, headers, flags, rawHeaders);
                await pushPromise.onRequest();
            }
            catch (error) {
                if (!stream.destroyed)
                    stream.close(http2.constants.NGHTTP2_CANCEL);
                this.logger.warn('Http2.ClientToProxy.ReadPushPromiseError', {
                    rawHeaders,
                    error,
                });
            }
        });
        this.events.on(proxyToServerH2Client, 'origin', origins => {
            for (const svcOrigin of origins) {
                let svcHostname;
                try {
                    svcHostname = new URL(svcOrigin).hostname;
                }
                catch {
                    continue;
                }
                if (!this.canShareConnection(mitmSocket, svcHostname))
                    continue;
                this.getSocketPoolByOrigin(svcOrigin).registerHttp2Session(proxyToServerH2Client, mitmSocket, binding);
            }
        });
        originSocketPool.registerHttp2Session(proxyToServerH2Client, mitmSocket, binding);
        try {
            await connectPromise.promise;
        }
        finally {
            proxyToServerH2Client.off('error', onConnectError);
            proxyToServerH2Client.off('close', onConnectClose);
        }
        return proxyToServerH2Client;
    }
}
MitmRequestAgent.defaultMaxConnectionsPerOrigin = 6;
exports.default = MitmRequestAgent;
function splitCookieCrumbs(headers) {
    for (const [name, value] of Object.entries(headers)) {
        if (name.toLowerCase() !== 'cookie' || typeof value !== 'string')
            continue;
        const crumbs = value.split('; ').filter(Boolean);
        if (crumbs.length > 1)
            headers[name] = crumbs;
    }
}
/**
 * Website certificates are verified unless a session sets allowInsecureCertificates,
 * or the environment sets ULX_MITM_ALLOW_INSECURE=true. A session setting wins over the environment.
 */
function shouldVerifyCertificates(session) {
    const allowInsecure = session.allowInsecureCertificates ?? env_1.default.allowInsecure;
    return allowInsecure !== true;
}
//# sourceMappingURL=MitmRequestAgent.js.map