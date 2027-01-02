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
const net = __importStar(require("net"));
const http = __importStar(require("http"));
const https = __importStar(require("https"));
const http2 = __importStar(require("http2"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const utils_1 = require("@stag-org/commons/lib/utils");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const CertificateGenerator_1 = __importDefault(require("@stag-org/unblocked-agent-mitm-socket/lib/CertificateGenerator"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const HttpRequestHandler_1 = __importDefault(require("../handlers/HttpRequestHandler"));
const RequestSession_1 = __importDefault(require("../handlers/RequestSession"));
const HttpUpgradeHandler_1 = __importDefault(require("../handlers/HttpUpgradeHandler"));
const env_1 = __importDefault(require("../env"));
const { log } = (0, Logger_1.default)(module);
const emptyResponse = `<html lang="en"><body></body></html>`;
// The browser runs on this machine, so the proxy accepts connections from it only
const listenHost = '127.0.0.1';
// Bound the loopback upload window separately from slow header delivery.
const httpOptions = {
    insecureHTTPParser: true,
    requestTimeout: 30 * 60_000,
    maxHeaderSize: 64 * 1024,
};
/**
 * This module is heavily inspired by 'https://github.com/joeferner/node-http-mitm-proxy'
 */
class MitmProxy {
    get port() {
        return this.httpPort;
    }
    get httpPort() {
        return this.httpServer.address()?.port;
    }
    get http2Port() {
        return this.http2Server.address()?.port;
    }
    get httpsPort() {
        return this.httpsServer.address()?.port;
    }
    constructor(options) {
        this.http2Sessions = new Set();
        // shared session params
        this.sessionById = {};
        this.sessionIdByProxyPassword = new Map();
        this.sessionIdByPort = {};
        this.portsBySessionId = {};
        this.serverConnects = new Set();
        this.events = new EventSubscriber_1.default();
        this.isClosing = false;
        this.secureContexts = {};
        // A browser sends no server name (SNI) for an IP address, so a shared server can't tell which certificate to
        // use. Each IP address gets its own servers.
        this.ipServers = new Set();
        this.ipServerPorts = {};
        this.options = options;
        this.certificateGenerator = options.certificateGenerator;
        this.httpServer = http.createServer(httpOptions);
        this.events.on(this.httpServer, 'connect', this.onHttpConnect.bind(this));
        this.events.on(this.httpServer, 'clientError', this.onClientError.bind(this));
        this.events.on(this.httpServer, 'request', this.onHttpRequest.bind(this, false));
        this.events.on(this.httpServer, 'upgrade', this.onHttpUpgrade.bind(this, false));
        this.httpsServer = this.createHttpsServer();
        this.http2Server = this.createHttp2Server();
    }
    close() {
        if (this.isClosing)
            return;
        this.isClosing = true;
        const startLogId = log.info('MitmProxy.Closing', {
            sessionId: this.isolatedProxyForSessionId ?? null,
        });
        const errors = [];
        for (const session of Object.values(this.sessionById)) {
            try {
                session.close();
            }
            catch (err) {
                errors.push(err);
            }
        }
        this.sessionById = {};
        this.sessionIdByProxyPassword.clear();
        for (const connect of this.serverConnects) {
            destroyConnection(connect);
        }
        this.secureContexts = {};
        try {
            this.httpServer.unref().close();
        }
        catch (err) {
            errors.push(err);
        }
        for (const session of this.http2Sessions) {
            try {
                session.socket?.unref()?.destroy();
                session.destroy();
            }
            catch (err) {
                errors.push(err);
            }
        }
        try {
            this.http2Sessions.clear();
            this.http2Server.unref().close();
        }
        catch (err) {
            errors.push(err);
        }
        try {
            this.httpsServer.unref().close();
        }
        catch (err) {
            errors.push(err);
        }
        for (const server of this.ipServers) {
            try {
                server.unref().close();
            }
            catch (err) {
                errors.push(err);
            }
        }
        this.ipServers.clear();
        this.ipServerPorts = {};
        this.events.close('error');
        log.stats('MitmProxy.Closed', {
            sessionId: this.isolatedProxyForSessionId ?? null,
            parentLogId: startLogId,
            closeErrors: errors,
        });
    }
    /////// RequestSessions //////////////////////////////////////////////////////////////////////////////////////////////
    registerSession(session, isDefault) {
        if (this.isClosing || session.isClosing) {
            if (isDefault)
                this.close();
            throw new IPendingWaitEvent_1.CanceledPromiseError('Cannot register a closed request session or proxy');
        }
        const { sessionId } = session;
        this.sessionById[sessionId] = session;
        this.sessionIdByProxyPassword.set(session.proxyPassword, sessionId);
        if (isDefault) {
            this.isolatedProxyForSessionId = sessionId;
            this.events.once(session, 'close', () => this.close());
        }
        else {
            // if not default, need to clear out entries
            this.events.once(session, 'close', () => setTimeout(() => this.removeSessionTracking(sessionId), 1e3).unref());
        }
    }
    removeSessionTracking(sessionId) {
        const ports = this.portsBySessionId[sessionId] || [];
        for (const port of ports) {
            if (this.sessionIdByPort[port] === sessionId)
                delete this.sessionIdByPort[port];
        }
        delete this.portsBySessionId[sessionId];
        const session = this.sessionById[sessionId];
        if (session)
            this.sessionIdByProxyPassword.delete(session.proxyPassword);
        delete this.sessionById[sessionId];
    }
    async listen() {
        try {
            await startServer(this.httpServer, this.options.port ?? 0);
            await startServer(this.httpsServer);
            await startServer(this.http2Server);
        }
        catch (error) {
            this.close();
            throw error;
        }
        // don't listen for errors until server already started
        this.events.on(this.httpServer, 'error', this.onGenericHttpError.bind(this, false));
        this.events.on(this.httpsServer, 'error', this.onGenericHttpError.bind(this, false));
        this.events.on(this.http2Server, 'error', this.onGenericHttpError.bind(this, true));
        return this;
    }
    async onHttpRequest(isSSL, clientToProxyRequest, proxyToClientResponse) {
        const sessionId = this.readSessionId(clientToProxyRequest.headers, clientToProxyRequest.socket.remotePort, clientToProxyRequest.socket.remoteAddress);
        if (!sessionId) {
            const socket = proxyToClientResponse.socket;
            if (socket)
                RequestSession_1.default.sendNeedsAuth(socket);
            return;
        }
        const requestSession = this.sessionById[sessionId];
        if (requestSession?.isClosing) {
            proxyToClientResponse.writeHead(503);
            proxyToClientResponse.end();
            return;
        }
        if (!requestSession) {
            log.warn('MitmProxy.RequestWithoutSession', {
                sessionId,
                isSSL,
                host: clientToProxyRequest.headers.host ?? clientToProxyRequest.headers[':authority'],
                url: clientToProxyRequest.url,
            });
            proxyToClientResponse.writeHead(504);
            proxyToClientResponse.end();
            return;
        }
        if (requestSession.bypassAllWithEmptyResponse) {
            proxyToClientResponse.end(emptyResponse);
            return;
        }
        try {
            await HttpRequestHandler_1.default.onRequest({
                isSSL,
                requestSession,
                clientToProxyRequest,
                proxyToClientResponse,
            });
        }
        catch (error) {
            // this can only happen during processing of request
            log.warn('MitmProxy.ErrorProcessingRequest', {
                sessionId,
                isSSL,
                error,
                host: clientToProxyRequest.headers.host ?? clientToProxyRequest.headers[':authority'],
                url: clientToProxyRequest.url,
            });
            try {
                proxyToClientResponse.writeHead(400);
                proxyToClientResponse.end('Bad request');
            }
            catch {
                // don't double throw or log
            }
        }
    }
    async onHttpUpgrade(isSSL, clientToProxyRequest, socket, head) {
        // Node removes the http server's own socket error handler when it hands an upgrade socket to
        // this listener. Without one here, a client that resets the connection while we answer one of
        // the early returns below (407, 504, closing) crashes the process with "read ECONNRESET".
        socket.on('error', error => this.onConnectError(clientToProxyRequest.url, 'ClientToProxy.UpgradeSocketError', error));
        // socket resumes in HttpUpgradeHandler.upgradeResponseHandler
        socket.pause();
        const sessionId = this.readSessionId(clientToProxyRequest.headers, clientToProxyRequest.socket.remotePort, clientToProxyRequest.socket.remoteAddress);
        if (!sessionId) {
            return RequestSession_1.default.sendNeedsAuth(socket);
        }
        const requestSession = this.sessionById[sessionId];
        if (requestSession?.isClosing) {
            // the session's sockets are closing: so must this one, or it stays open, paused, after the browser left
            socket.destroy();
            return;
        }
        if (!requestSession) {
            log.warn('MitmProxy.UpgradeRequestWithoutSession', {
                sessionId,
                isSSL,
                host: clientToProxyRequest.headers.host,
                url: clientToProxyRequest.url,
            });
            socket.end('HTTP/1.1 504 Proxy Error\r\n\r\n');
            return;
        }
        try {
            await HttpUpgradeHandler_1.default.onUpgrade({
                isSSL,
                socket,
                head,
                requestSession,
                clientToProxyRequest,
            });
        }
        catch (error) {
            this.onClientError(error, socket);
        }
    }
    async onHttpConnect(request, socket, head) {
        // Node removes the http server's own socket error handler when it hands a CONNECT socket to this
        // listener, so attach ours before any early return. Chrome first sends CONNECT without
        // credentials and gets a 407 below; if it resets that socket (page or browser closing), an
        // unhandled 'error' would crash the process with "read ECONNRESET".
        socket.on('error', error => {
            this.onConnectError(request.url, 'ClientToProxy.ConnectError', error);
            this.serverConnects.delete(socket);
        });
        if (this.isClosing)
            return this.tryCloseConnectSocket(socket);
        const sessionId = this.readSessionId(request.headers, request.socket.remotePort, request.socket.remoteAddress);
        if (!sessionId) {
            return RequestSession_1.default.sendNeedsAuth(socket);
        }
        if (this.sessionById[sessionId]?.refuseConnects) {
            // nothing reaches the site, and no tunnel is left for Chrome to reuse later
            socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
            return;
        }
        this.serverConnects.add(socket);
        socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
        // we need first byte of data to detect if request is SSL encrypted
        if (!head || head.length === 0) {
            head = await new Promise(resolve => {
                function finish(data = Buffer.alloc(0)) {
                    socket.off('data', finish);
                    socket.off('end', abort);
                    socket.off('close', abort);
                    socket.off('error', abort);
                    resolve(data);
                }
                function abort() {
                    finish();
                }
                if (socket.destroyed || socket.readableEnded)
                    return abort();
                socket.once('end', abort);
                socket.once('close', abort);
                socket.once('error', abort);
                socket.once('data', finish);
            });
            if (!head.length) {
                this.serverConnects.delete(socket);
                socket.destroy();
                return;
            }
        }
        socket.pause();
        let proxyToProxyPort = this.httpPort;
        // for https we create a new connect back to the https server so we can have the proper cert and see the traffic
        if (MitmProxy.isTlsByte(head)) {
            proxyToProxyPort = this.httpsPort;
            // URL is in the form 'hostname:port', with an IPv6 hostname in brackets
            const [, hostname, port] = request.url.match(/^(.*?)(?::(\d*))?$/);
            const address = hostname.replace(/^\[(.*)\]$/, '$1');
            const isIpAddress = net.isIP(address) !== 0;
            try {
                const [isHttp2] = await Promise.all([
                    this.isHttp2(sessionId, hostname, port),
                    isIpAddress ? undefined : this.addSecureContext(hostname),
                ]);
                if (isIpAddress) {
                    proxyToProxyPort = await this.getIpServerPort(address, isHttp2);
                }
                else if (isHttp2) {
                    proxyToProxyPort = this.http2Port;
                }
            }
            catch (error) {
                if (!(error instanceof IPendingWaitEvent_1.CanceledPromiseError)) {
                    this.onConnectError(request.url, 'ClientToProxy.GenerateCertError', error);
                }
                return this.tryCloseConnectSocket(socket);
            }
        }
        if (!proxyToProxyPort) {
            if (this.isClosing)
                return;
            this.onConnectError(request.url, 'ClientToProxy.HttpConnectError', new Error('The proxy is not listening'));
            return this.tryCloseConnectSocket(socket);
        }
        try {
            const connectedPromise = (0, utils_1.createPromise)();
            const proxyConnection = net.connect({ host: listenHost, port: proxyToProxyPort, allowHalfOpen: false }, connectedPromise.resolve);
            this.serverConnects.add(proxyConnection);
            proxyConnection.on('error', error => {
                connectedPromise.reject(error, true);
                if (!socket.destroyed && socket.writable && socket.readable) {
                    socket.destroy(error);
                }
            });
            proxyConnection.once('end', () => this.serverConnects.delete(proxyConnection));
            socket.once('end', () => this.serverConnects.delete(socket));
            proxyConnection.once('close', () => {
                connectedPromise.reject(new IPendingWaitEvent_1.CanceledPromiseError('Loopback connection closed'), true);
                this.serverConnects.delete(proxyConnection);
                destroyConnection(socket);
            });
            socket.once('close', () => destroyConnection(proxyConnection));
            await connectedPromise;
            if (this.isClosing || proxyConnection.destroyed || socket.destroyed) {
                destroyConnection(proxyConnection);
                return;
            }
            this.registerProxySession(proxyConnection, sessionId);
            socket.setNoDelay(true);
            proxyConnection.setNoDelay(true);
            // create a tunnel back to the same proxy
            socket.pipe(proxyConnection).pipe(socket);
            if (head.length)
                socket.emit('data', head);
            socket.resume();
        }
        catch (error) {
            if (this.isClosing)
                return;
            if (!(error instanceof IPendingWaitEvent_1.CanceledPromiseError)) {
                this.onConnectError(request.url, 'ClientToProxy.HttpConnectError', error);
            }
            this.tryCloseConnectSocket(socket);
        }
    }
    onHttp2Session(session) {
        this.http2Sessions.add(session);
        this.events.once(session, 'close', () => this.http2Sessions.delete(session));
    }
    async isHttp2(sessionId, hostname, port) {
        try {
            const requestSession = this.sessionById[sessionId];
            if (!requestSession)
                return false;
            if (requestSession.bypassAllWithEmptyResponse ||
                (await requestSession.willInterceptRequest(new URL(`https://${hostname}:${port}`))) ||
                (await requestSession.willInterceptRequest(new URL(`https://${hostname}`)))) {
                return false;
            }
            return await requestSession.requestAgent.isHostAlpnH2(hostname, port);
        }
        catch (error) {
            if (error instanceof IPendingWaitEvent_1.CanceledPromiseError) {
                return false;
            }
            log.warn('Connect.AlpnLookupError', {
                hostname,
                error,
                sessionId,
            });
        }
        return false;
    }
    /////// ERROR HANDLING ///////////////////////////////////////////////////////
    onGenericHttpError(isHttp2, error) {
        const logLevel = this.isClosing ? 'stats' : 'error';
        log[logLevel](`Mitm.Http${isHttp2 ? '2' : ''}ServerError`, {
            sessionId: this.isolatedProxyForSessionId ?? null,
            error,
        });
    }
    tryCloseConnectSocket(socket) {
        this.serverConnects.delete(socket);
        // an abandoned CONNECT must not leave Chrome's tunnel socket open (#212)
        try {
            if (!socket.destroyed)
                socket.destroy();
        }
        catch {
            // already closed
        }
    }
    onClientError(error, socket) {
        if (error.code === 'ECONNRESET' || !socket.writable) {
            return;
        }
        log.error('Mitm.Http.ClientError', {
            sessionId: this.isolatedProxyForSessionId ?? null,
            error,
            socketAddress: socket.address(),
        });
        try {
            socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
        }
        catch {
            // just drown these
        }
    }
    onConnectError(hostname, errorKind, error) {
        const errorCodes = [error.errno, error.code];
        if (errorCodes.includes('ECONNRESET')) {
            log.info(`Got ECONNRESET on Proxy Connect, ignoring.`, {
                sessionId: this.isolatedProxyForSessionId ?? null,
                hostname,
            });
        }
        else if (errorCodes.includes('ECONNABORTED')) {
            log.info(`Got ECONNABORTED on Proxy Connect, ignoring.`, {
                sessionId: this.isolatedProxyForSessionId ?? null,
                hostname,
            });
        }
        else if (errorCodes.includes('ERR_STREAM_UNSHIFT_AFTER_END_EVENT')) {
            log.info(`Got ERR_STREAM_UNSHIFT_AFTER_END_EVENT on Proxy Connect, ignoring.`, {
                sessionId: this.isolatedProxyForSessionId ?? null,
                hostname,
                errorKind,
            });
        }
        else if (errorCodes.includes('EPIPE')) {
            log.info(`Got EPIPE on Proxy Connect, ignoring.`, {
                sessionId: this.isolatedProxyForSessionId ?? null,
                hostname,
                errorKind,
            });
        }
        else {
            const logLevel = this.isClosing ? 'stats' : 'error';
            log[logLevel]('MitmConnectError', {
                sessionId: this.isolatedProxyForSessionId ?? null,
                errorKind,
                error,
                errorCodes,
                hostname,
            });
        }
    }
    async addSecureContext(hostname) {
        if (this.isClosing)
            return;
        this.secureContexts[hostname] ??= this.certificateGenerator
            .getCertificate(hostname)
            .then(cert => {
            if (!cert.cert || !cert.key)
                return;
            const context = { cert: cert.cert, key: cert.key };
            this.http2Server.addContext(hostname, context);
            this.httpsServer.addContext(hostname, context);
        });
        const pending = this.secureContexts[hostname];
        try {
            await pending;
        }
        catch (error) {
            if (this.secureContexts[hostname] === pending)
                delete this.secureContexts[hostname];
            if (error instanceof IPendingWaitEvent_1.CanceledPromiseError || this.isClosing)
                return;
            throw error;
        }
    }
    createHttpsServer(certificate) {
        const server = https.createServer({ ...httpOptions, ...certificate });
        this.events.on(server, 'connect', this.onHttpConnect.bind(this));
        this.events.on(server, 'request', this.onHttpRequest.bind(this, true));
        this.events.on(server, 'upgrade', this.onHttpUpgrade.bind(this, true));
        return server;
    }
    createHttp2Server(certificate) {
        const server = http2.createSecureServer({
            allowHTTP1: true,
            maxHeaderListPairs: 512,
            ...certificate,
        });
        this.events.on(server, 'session', this.onHttp2Session.bind(this));
        this.events.on(server, 'sessionError', (error) => {
            // The second argument is a session. Node owns shutdown of its underlying socket.
            if (error.code !== 'ECONNRESET')
                log.error('Mitm.Http2.SessionError', {
                    sessionId: this.isolatedProxyForSessionId ?? null,
                    error,
                });
        });
        this.events.on(server, 'request', this.onHttpRequest.bind(this, true));
        this.events.on(server, 'upgrade', this.onHttpUpgrade.bind(this, true));
        return server;
    }
    async getIpServerPort(address, isHttp2) {
        if (this.isClosing)
            return;
        const key = `${isHttp2 ? 'http2' : 'https'} ${address}`;
        this.ipServerPorts[key] ??= this.startIpServer(address, isHttp2);
        const pending = this.ipServerPorts[key];
        try {
            return await pending;
        }
        catch (error) {
            if (this.ipServerPorts[key] === pending)
                delete this.ipServerPorts[key];
            throw error;
        }
    }
    async startIpServer(address, isHttp2) {
        const { cert, key } = await this.certificateGenerator.getCertificate(address);
        if (!cert || !key || this.isClosing)
            return;
        const server = isHttp2
            ? this.createHttp2Server({ cert, key })
            : this.createHttpsServer({ cert, key });
        await startServer(server);
        if (this.isClosing) {
            server.close();
            return;
        }
        this.ipServers.add(server);
        this.events.on(server, 'error', this.onGenericHttpError.bind(this, isHttp2));
        return server.address().port;
    }
    /////// SESSION ID MGMT //////////////////////////////////////////////////////////////////////////////////////////////
    readSessionId(requestHeaders, remotePort, remoteAddress) {
        if (this.isolatedProxyForSessionId)
            return this.isolatedProxyForSessionId;
        const authHeader = requestHeaders['proxy-authorization'];
        if (!authHeader) {
            // a tunnel this proxy opened to itself (see registerProxySession)
            if (remotePort === undefined || !isLoopbackAddress(remoteAddress))
                return undefined;
            return this.sessionIdByPort[remotePort];
        }
        // a header without credentials ("Basic") reads as none
        const [, password] = Buffer.from(authHeader.split(' ')[1] ?? '', 'base64')
            .toString()
            .split(':');
        return password ? this.sessionIdByProxyPassword.get(password) : undefined;
    }
    registerProxySession(loopbackProxySocket, sessionId) {
        // local port is the side that originates from our http server
        const localPort = loopbackProxySocket.localPort;
        // a connected socket always has one
        if (localPort === undefined)
            return;
        this.portsBySessionId[sessionId] ??= new Set();
        this.portsBySessionId[sessionId].add(localPort);
        this.sessionIdByPort[localPort] = sessionId;
        loopbackProxySocket.once('close', () => {
            this.serverConnects.delete(loopbackProxySocket);
            this.portsBySessionId[sessionId]?.delete(localPort);
            if (this.sessionIdByPort[localPort] === sessionId)
                delete this.sessionIdByPort[localPort];
        });
    }
    static createCertificateGenerator(store, sslCaDir) {
        sslCaDir ??= env_1.default.defaultStorageDirectory;
        return new CertificateGenerator_1.default({ storageDir: sslCaDir, store });
    }
    static async start(certificateGenerator) {
        const proxy = new MitmProxy({ certificateGenerator });
        await proxy.listen();
        return proxy;
    }
    static isTlsByte(buffer) {
        // check for clienthello byte
        return buffer[0] === 0x16;
    }
}
exports.default = MitmProxy;
function destroyConnection(socket) {
    try {
        socket.unref().destroy();
    }
    catch {
        // nothing to do
    }
}
function isLoopbackAddress(address) {
    if (address?.startsWith('::ffff:'))
        address = address.slice('::ffff:'.length);
    return address === '::1' || !!address?.startsWith('127.');
}
function startServer(server, listenPort) {
    return new Promise((resolve, reject) => {
        try {
            server.once('error', reject);
            server.listen(listenPort ?? 0, listenHost, resolve);
        }
        catch (err) {
            reject(err);
        }
    });
}
//# sourceMappingURL=MitmProxy.js.map