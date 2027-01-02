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
exports.certificateCoversHost = exports.CertificateError = void 0;
const net = __importStar(require("net"));
const nanoid_1 = require("nanoid");
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const IpcUtils_1 = require("@stag-org/commons/lib/IpcUtils");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const UpstreamProxyErrors_1 = require("@stag-org/unblocked-specification/agent/net/UpstreamProxyErrors");
const CertificateError_1 = __importDefault(require("./lib/CertificateError"));
exports.CertificateError = CertificateError_1.default;
const certificateCoversHost_1 = __importDefault(require("./lib/certificateCoversHost"));
exports.certificateCoversHost = certificateCoversHost_1.default;
let idCounter = 0;
class MitmSocket extends eventUtils_1.TypedEventEmitter {
    get isWebsocket() {
        return this.connectOpts.isWebsocket === true;
    }
    constructor(sessionId, logger, connectOpts) {
        super();
        this.sessionId = sessionId;
        this.connectOpts = connectOpts;
        this.alpn = 'http/1.1';
        this.id = (idCounter += 1);
        this.isConnected = false;
        this.isReused = false;
        this.isClosing = false;
        this.closedPromise = new Resolvable_1.default();
        this.receivedEOF = false;
        this.relayFailed = false;
        this.listening = new Resolvable_1.default();
        this.socketReadyPromise = new Resolvable_1.default();
        this.events = new EventSubscriber_1.default();
        this.callStack = new Error().stack?.replace('Error:', '').trim() ?? '';
        this.serverName = connectOpts.servername;
        this.logger = logger.createChild(module);
        this.connectOpts.isSsl ??= true;
        this.socketPath = (0, IpcUtils_1.createIpcSocketPath)(`agent-${(0, nanoid_1.nanoid)()}`);
        // start listening
        this.server = new net.Server().unref();
        this.events.on(this.server, 'connection', this.onConnected.bind(this));
        this.events.once(this.server, 'listening', () => this.listening.resolve());
        this.events.on(this.server, 'error', error => {
            if (this.isClosing)
                return;
            this.logger.warn('IpcSocketServerError', { error });
            this.listening.reject(error, true);
            this.connectPromise?.reject(error, true);
            this.close();
        });
        try {
            this.server.listen(this.socketPath);
        }
        catch (error) {
            this.listening.reject(error, true);
            this.close();
        }
        this.createTime = new Date();
        this.close = this.close.bind(this);
        this.onSocketEnded = this.onSocketEnded.bind(this);
    }
    isReusable() {
        if (this.relayFailed || !this.socket || this.isClosing || !this.isConnected)
            return false;
        return this.socket.writable && !this.socket.destroyed;
    }
    setProxyUrl(url) {
        this.connectOpts.proxyUrl = url;
    }
    /**
     * Whether this connection's certificate is valid for `hostname`. Undefined when the certificate names are unknown.
     */
    isCertificateValidFor(hostname) {
        if (!this.certificateNames)
            return undefined;
        return (0, certificateCoversHost_1.default)(this.certificateNames, hostname);
    }
    isHttp2() {
        return this.alpn === 'h2';
    }
    close() {
        if (this.isClosing)
            return;
        const parentLogId = this.logger.info(`MitmSocket.Closing`);
        this.isClosing = true;
        clearTimeout(this.closeAfterConnectErrorTimeout);
        this.closeTime = new Date();
        const error = buildConnectError(this.connectError ?? `Failed to connect to ${this.serverName}`, this.callStack, this.serverName);
        this.listening.reject(error, true);
        this.connectPromise?.reject(error, true);
        this.socketReadyPromise.reject(error, true);
        this.emit('close');
        this.cleanupSocket();
        this.closedPromise.resolve(this.closeTime);
        this.events.close('error');
        this.removeAllListeners();
        this.logger.stats(`MitmSocket.Closed`, {
            parentLogId,
        });
    }
    /**
     * The connect process reports why a connect failed (eg, a certificate that failed verification) on its own
     * channel. That report can arrive after it has closed this socket, so wait for it briefly before closing.
     */
    onSocketEnded() {
        if (this.isClosing)
            return;
        const isConnectPending = this.connectPromise && !this.connectPromise.isResolved;
        if (isConnectPending && !this.connectError) {
            this.closeAfterConnectErrorTimeout ??= setTimeout(this.close, 1e3).unref();
            return;
        }
        this.close();
    }
    onConnected(socket) {
        if (this.isClosing) {
            socket.destroy();
            return;
        }
        this.ipcConnectionTime = new Date();
        this.socket = socket;
        this.events.on(socket, 'error', error => {
            this.logger.warn('MitmSocket.SocketError', {
                sessionId: this.sessionId,
                error,
                socketPath: this.socketPath,
                host: this.connectOpts?.host,
            });
            if (error?.code === 'ENOENT') {
                this.errorTime = new Date();
                this.close();
            }
            this.isConnected = false;
        });
        this.events.on(socket, 'end', this.onSocketEnded);
        this.events.once(socket, 'close', this.onSocketEnded);
        this.socketReadyPromise.resolve();
    }
    async connect(session, connectTimeoutMillis = 30e3) {
        if (!session || session.isClosing) {
            this.close();
            throw new IPendingWaitEvent_1.CanceledPromiseError('Socket session closed before connecting');
        }
        // minimum of 1 second
        if (connectTimeoutMillis < 1e3)
            connectTimeoutMillis = 1e3;
        this.connectPromise = new Resolvable_1.default();
        const timeout = new Resolvable_1.default(connectTimeoutMillis, `Timeout connecting to ${this.serverName ?? 'host'} at ${this.connectOpts.host}:${this.connectOpts.port}`);
        try {
            await Promise.race([
                timeout.promise,
                Promise.all([
                    this.listening.promise.then(() => {
                        if (this.isClosing || session.isClosing)
                            throw new IPendingWaitEvent_1.CanceledPromiseError('Socket closed before connecting');
                        return session.requestSocket(this);
                    }),
                    this.connectPromise.promise,
                    this.socketReadyPromise.promise,
                ]),
            ]);
            if (this.isClosing || !this.socket || this.socket.destroyed)
                throw buildConnectError(this.connectError ?? 'Socket closed during connect', this.callStack, this.serverName);
            this.isConnected = true;
            this.emit('connect');
        }
        catch (error) {
            this.close();
            throw error;
        }
        finally {
            timeout.resolve();
        }
    }
    onMessage(message) {
        const status = message?.status;
        if (status === 'connected') {
            if (this.isClosing)
                return;
            this.connectTime = new Date();
            if (message.alpn)
                this.alpn = message.alpn;
            if (message.rawApplicationSettings) {
                // settings are http2 frames
                this.rawApplicationSettings = Buffer.from(message.rawApplicationSettings, 'base64');
                const acceptChFrame = message.alps?.AcceptChPayload
                    ? Buffer.from(message.alps.AcceptChPayload, 'base64')
                    : null;
                this.alps = {
                    acceptCh: acceptChFrame ? readAcceptChEntry(acceptChFrame) : undefined,
                    settings: message.alps?.Settings?.map((x) => {
                        return {
                            id: x.id,
                            value: x.Val,
                        };
                    }),
                };
            }
            this.remoteAddress = message.remoteAddress;
            this.localAddress = message.localAddress;
            if (Array.isArray(message.certificateNames))
                this.certificateNames = message.certificateNames;
            this.connectPromise?.resolve();
        }
        else if (status === 'error') {
            const step = message['error-step'];
            if (this.connectTime && (step === 'readErr' || step === 'writeErr')) {
                // Error and closing travel on a separate pipe. Bytes already handed
                // to the data socket still belong to the caller, even while paused.
                this.errorTime = new Date();
                this.relayFailed = true;
                this.logger.info('MitmSocket.relayError', { step, host: this.connectOpts.host });
                return;
            }
            this.onError(message.error);
        }
        else if (status === 'eof') {
            this.receivedEOF = true;
            setImmediate(() => {
                if (this.isClosing)
                    return;
                this.emit('eof');
            });
        }
        else if (status === 'closing') {
            // A control message can overtake buffered response bytes. Let the data
            // socket deliver its own end before destroying it.
            if ((this.receivedEOF || this.relayFailed) && !this.socket?.destroyed)
                return;
            setImmediate(this.close.bind(this));
        }
    }
    onExit() {
        if (!this.connectPromise?.isResolved || !this.socketReadyPromise.isResolved)
            this.connectError ??= 'Socket process exited during connect';
        this.triggerConnectErrorIfNeeded();
        this.close();
    }
    triggerConnectErrorIfNeeded() {
        if (this.connectPromise?.isResolved)
            return;
        this.connectPromise?.reject(buildConnectError(this.connectError ?? `Socket process exited during connect`, this.callStack, this.serverName));
    }
    onError(message) {
        this.errorTime = new Date();
        // The IPC error is authoritative regardless of platform-specific wording.
        // Strip only a wrapper prefix. Upstream response text can itself contain "Error:".
        this.connectError ??= message.trim().replace(/^Error:\s*/, '');
        this.logger.info('MitmSocket.error', { message, host: this.connectOpts.host });
        this.triggerConnectErrorIfNeeded();
        this.close();
    }
    cleanupSocket() {
        if (this.socket) {
            this.socket.unref();
            this.socket.destroy();
        }
        this.server.unref().close();
        this.server.removeAllListeners();
        this.isConnected = false;
        delete this.socket;
    }
}
exports.default = MitmSocket;
class Socks5ProxyConnectError extends Error {
    constructor() {
        super(...arguments);
        this.name = 'Socks5ProxyConnectError';
        this.code = UpstreamProxyErrors_1.UpstreamProxyErrorCode.Connect;
    }
}
class HttpProxyConnectError extends Error {
    constructor() {
        super(...arguments);
        this.name = 'HttpProxyConnectError';
        this.code = UpstreamProxyErrors_1.UpstreamProxyErrorCode.Connect;
    }
}
class SocketConnectError extends Error {
    constructor() {
        super(...arguments);
        this.name = 'SocketConnectError';
    }
}
/**
 * Reads the first entry of an ACCEPT_CH frame: a 2-byte origin length, the origin, a 2-byte value length and the
 * value. Returns undefined if the frame is too short to hold the entry.
 */
function readAcceptChEntry(frame) {
    if (frame.length < 2)
        return undefined;
    const valueLengthOffset = 2 + frame.readUint16BE(0);
    if (frame.length < valueLengthOffset + 2)
        return undefined;
    const valueOffset = valueLengthOffset + 2;
    const valueEnd = valueOffset + frame.readUint16BE(valueLengthOffset);
    if (frame.length < valueEnd)
        return undefined;
    const value = frame.subarray(valueOffset, valueEnd).toString('utf8');
    return {
        domain: frame.subarray(2, valueLengthOffset).toString('utf8'),
        headers: value
            .split(',')
            .map(x => x.trim())
            .filter(Boolean),
    };
}
function buildConnectError(connectError, callStack, host) {
    let error;
    connectError ??= 'Error connecting to host';
    if (CertificateError_1.default.isVerificationError(connectError) && !connectError.includes('PROXY_ERR')) {
        error = CertificateError_1.default.fromVerificationError(connectError, host);
    }
    else if (connectError.includes('SOCKS5_PROXY_ERR')) {
        error = new Socks5ProxyConnectError(connectError.replace('SOCKS5_PROXY_ERR', 'Socks5 Proxy Connect Error').trim());
    }
    else if (connectError.includes('HTTP_PROXY_ERR')) {
        const proxyError = new HttpProxyConnectError(connectError.replace('HTTP_PROXY_ERR', 'Http Proxy Connect Error').trim());
        const statusMatch = connectError.match(/HTTP_PROXY_ERR connection refused \((\d{3})\)/);
        if (statusMatch)
            proxyError.proxyStatusCode = Number(statusMatch[1]);
        error = proxyError;
    }
    else {
        error = new SocketConnectError(connectError.trim());
    }
    error.stack += `\n${'------DIAL'.padEnd(50, '-')}\n    `;
    error.stack += callStack;
    return error;
}
//# sourceMappingURL=index.js.map