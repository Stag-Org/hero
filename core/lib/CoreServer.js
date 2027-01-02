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
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const net_1 = require("@stag-org/net");
const crypto_1 = require("crypto");
const http = __importStar(require("http"));
const WebSocket = require("ws");
const { log } = (0, Logger_1.default)(module);
/**
 * Serves a HeroCore over WebSockets to clients on other processes or machines. It refuses connections without the
 * shared secret, connections from web pages not in allowedOrigins, and messages larger than maxPayloadBytes.
 */
class CoreServer {
    /** null until the server listens */
    get address() {
        const address = this.httpServer.address();
        if (!address)
            return null;
        const host = address.family === 'IPv6' ? `[${address.address}]` : address.address;
        return `${host}:${address.port}`;
    }
    constructor(core, options) {
        this.core = core;
        this.options = options;
        this.connections = new Set();
        if (typeof options?.authToken !== 'string' ||
            options.authToken.length < CoreServer.minAuthTokenLength) {
            throw new Error(`A CoreServer needs an authToken of at least ${CoreServer.minAuthTokenLength} characters. Clients must send it to connect.`);
        }
        if (/\s/.test(options.authToken))
            throw new Error('A CoreServer authToken cannot contain whitespace.');
        this.authTokenHash = hash(options.authToken);
        this.allowedOrigins = new Set(options.allowedOrigins ?? []);
        this.httpServer = http.createServer((req, res) => {
            res.writeHead(426, { 'content-type': 'text/plain' });
            res.end('Hero Core accepts WebSocket connections only.');
        });
        this.wsServer = new WebSocket.Server({
            server: this.httpServer,
            maxPayload: options.maxPayloadBytes ?? 16 * 1024 * 1024,
            verifyClient: (info, callback) => {
                const refusal = this.getRefusal(info.req);
                if (refusal) {
                    log.warn('CoreServer.RefusedConnection', {
                        reason: refusal.reason,
                        remoteAddress: info.req.socket.remoteAddress,
                        sessionId: null,
                    });
                    callback(false, refusal.status, refusal.reason);
                    return;
                }
                callback(true);
            },
        });
        // ws also forwards errors from the underlying HTTP server.
        this.wsServer.on('error', error => log.warn('CoreServer.ServerError', { error, sessionId: null }));
        this.wsServer.on('connection', this.onConnection.bind(this));
    }
    async listen() {
        await new Promise((resolve, reject) => {
            this.httpServer.once('error', reject);
            this.httpServer.listen(this.options.port ?? 0, this.options.host ?? '127.0.0.1', () => {
                this.httpServer.off('error', reject);
                resolve();
            });
        });
        // listening, so the server has an address
        return this.address;
    }
    async close() {
        const draining = [...this.connections];
        for (const client of this.wsServer.clients)
            client.terminate();
        await new Promise(resolve => this.wsServer.close(() => resolve()));
        await Promise.all(draining.map(connection => connection.disconnect()));
        await new Promise(resolve => {
            this.httpServer.close(() => resolve());
            this.httpServer.closeAllConnections();
        });
    }
    getRefusal(req) {
        const origin = req.headers.origin;
        if (origin && !this.allowedOrigins.has(origin)) {
            return { status: 403, reason: 'Origin not allowed' };
        }
        const authorization = req.headers.authorization ?? '';
        const [scheme, token] = authorization.split(' ');
        if (scheme !== 'Bearer' || !token || !(0, crypto_1.timingSafeEqual)(hash(token), this.authTokenHash)) {
            return { status: 401, reason: 'Missing or invalid authToken' };
        }
        return null;
    }
    onConnection(webSocket, req) {
        const transport = new net_1.WsTransportToClient(webSocket, req);
        const connection = this.core.addConnection(transport);
        this.connections.add(connection);
        connection.once('disconnected', () => this.connections.delete(connection));
    }
}
CoreServer.minAuthTokenLength = 16;
exports.default = CoreServer;
function hash(value) {
    return (0, crypto_1.createHash)('sha256').update(value).digest();
}
//# sourceMappingURL=CoreServer.js.map