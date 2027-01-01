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
exports.default = startHttpServer;
const http = __importStar(require("http"));
const crypto_1 = require("crypto");
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const createServer_1 = __importDefault(require("./createServer"));
function hasToken(req, token) {
    const header = req.headers.authorization ?? '';
    const [scheme, value] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !value)
        return false;
    const a = Buffer.from(value);
    const b = Buffer.from(token);
    return a.length === b.length && (0, crypto_1.timingSafeEqual)(a, b);
}
async function readJson(req) {
    const chunks = [];
    for await (const chunk of req)
        chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    return body ? JSON.parse(body) : undefined;
}
/**
 * Serves the MCP tools over Streamable HTTP. Every request needs the bearer token; each MCP session gets its own
 * Hero session, closed when the MCP session ends.
 */
async function startHttpServer(options) {
    if (!options.token || options.token.length < 16) {
        throw new Error('The HTTP transport needs a token of at least 16 characters (HERO_MCP_TOKEN).');
    }
    const path = options.path ?? '/mcp';
    const timers = new Map();
    let shuttingDown = false;
    const pending = new Set();
    let failure;
    function track(work) {
        const saved = work.catch(error => {
            failure ??= { error };
        });
        pending.add(saved);
        void saved.then(() => pending.delete(saved));
    }
    const transports = new Map();
    const server = http.createServer(async (req, res) => {
        try {
            if (!req.url || new URL(req.url, 'http://localhost').pathname !== path) {
                res.writeHead(404).end();
                return;
            }
            if (!hasToken(req, options.token)) {
                res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end('Unauthorized');
                return;
            }
            const sessionId = req.headers['mcp-session-id'];
            let body;
            try {
                body = req.method === 'POST' ? await readJson(req) : undefined;
            }
            catch (error) {
                if (!(error instanceof SyntaxError))
                    throw error;
                res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({
                    jsonrpc: '2.0',
                    id: null,
                    error: { code: -32700, message: 'Parse error' },
                }));
                return;
            }
            if (shuttingDown) {
                res.writeHead(503).end();
                return;
            }
            let transport = sessionId ? transports.get(sessionId) : undefined;
            if (!transport) {
                if (sessionId || req.method !== 'POST' || !(0, types_js_1.isInitializeRequest)(body)) {
                    res.writeHead(sessionId ? 404 : 400, { 'content-type': 'application/json' }).end(JSON.stringify({
                        jsonrpc: '2.0',
                        error: { code: -32000, message: 'No valid MCP session: initialize first.' },
                        id: null,
                    }));
                    return;
                }
                // remote clients don't reach this machine's or its network's services unless the operator allows it
                const { server: mcpServer, closeSession } = (0, createServer_1.default)({
                    ...options,
                    allowPrivateNetwork: options.allowPrivateNetwork ?? false,
                });
                const newTransport = new streamableHttp_js_1.StreamableHTTPServerTransport({
                    sessionIdGenerator: () => (0, crypto_1.randomUUID)(),
                    onsessioninitialized: id => {
                        transports.set(id, newTransport);
                    },
                });
                newTransport.onclose = () => {
                    clearTimeout(timers.get(newTransport));
                    timers.delete(newTransport);
                    if (newTransport.sessionId)
                        transports.delete(newTransport.sessionId);
                    track(closeSession());
                    track(mcpServer.close());
                };
                await mcpServer.connect(newTransport);
                transport = newTransport;
            }
            const active = transport;
            clearTimeout(timers.get(active));
            timers.set(active, setTimeout(() => {
                if (active.sessionId)
                    transports.delete(active.sessionId);
                timers.delete(active);
                track(active.close());
            }, options.idleTimeoutMs ?? 900000).unref());
            await active.handleRequest(req, res, body);
        }
        catch (error) {
            if (!res.headersSent)
                res.writeHead(500).end(String(error?.message ?? error));
        }
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(options.port ?? 0, options.host ?? '127.0.0.1', resolve);
    });
    const address = server.address();
    const host = address.address.includes(':') ? `[${address.address}]` : address.address;
    return {
        server,
        url: `http://${host}:${address.port}${path}`,
        async close() {
            shuttingDown = true;
            const stopped = new Promise(resolve => server.close(() => resolve()));
            await Promise.all([...transports.values()].map(async (transport) => {
                try {
                    await transport.close();
                }
                catch (error) {
                    failure ??= { error };
                }
            }));
            server.closeIdleConnections();
            await stopped;
            while (pending.size)
                await Promise.all(pending);
            if (failure)
                throw failure.error;
        },
    };
}
//# sourceMappingURL=httpServer.js.map