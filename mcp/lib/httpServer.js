"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = startHttpServer;
const http = require("http");
const crypto_1 = require("crypto");
// eslint-disable-next-line import/no-unresolved -- resolved through the SDK's package exports
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
// eslint-disable-next-line import/no-unresolved -- resolved through the SDK's package exports
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const createServer_1 = require("./createServer");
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
            const body = req.method === 'POST' ? await readJson(req) : undefined;
            let transport = sessionId ? transports.get(sessionId) : undefined;
            if (!transport) {
                if (sessionId || req.method !== 'POST' || !(0, types_js_1.isInitializeRequest)(body)) {
                    res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({
                        jsonrpc: '2.0',
                        error: { code: -32000, message: 'No valid MCP session: initialize first.' },
                        id: null,
                    }));
                    return;
                }
                // remote clients don't reach this machine's or its network's services unless the operator allows it
                const { server: mcpServer } = (0, createServer_1.default)({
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
                    if (newTransport.sessionId)
                        transports.delete(newTransport.sessionId);
                    void mcpServer.close();
                };
                await mcpServer.connect(newTransport);
                transport = newTransport;
            }
            await transport.handleRequest(req, res, body);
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
            for (const transport of transports.values())
                await transport.close().catch(() => null);
            await new Promise(resolve => server.close(resolve));
        },
    };
}
//# sourceMappingURL=httpServer.js.map