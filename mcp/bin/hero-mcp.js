#!/usr/bin/env node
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
const Fs = __importStar(require("fs"));
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const createServer_1 = __importDefault(require("../lib/createServer"));
const httpServer_1 = __importDefault(require("../lib/httpServer"));
const usage = `Usage: hero-mcp [--config <file.json>] [--core <host:port>] [--http [--port 8931] [--host 127.0.0.1]]

Serves Hero's browsing tools over MCP. stdio by default (for a local MCP client); --http serves
Streamable HTTP at /mcp and needs HERO_MCP_TOKEN (clients send "Authorization: Bearer <token>").

  --config  JSON with heroOptions, allowDomains, denyDomains, allowPrivateNetwork, maxPages,
            maxSnapshotChars, maxMarkdownChars, allowJavaScript, timeoutMs.
  --core    Use a running Hero Core. Set HERO_CORE_AUTH_TOKEN or configure connectionToCore.authToken.`;
async function main(argv) {
    const args = new Map();
    for (let i = 0; i < argv.length; i += 1) {
        const [name, ...parts] = argv[i].split('=');
        const inline = parts.length ? parts.join('=') : undefined;
        const next = argv[i + 1];
        if (inline !== undefined)
            args.set(name, inline);
        else if (next && !next.startsWith('--')) {
            args.set(name, next);
            i += 1;
        }
        else
            args.set(name, true);
    }
    if (args.has('--help') || args.has('-h')) {
        process.stderr.write(`${usage}\n`);
        return;
    }
    const options = args.has('--config')
        ? JSON.parse(Fs.readFileSync(String(args.get('--config')), 'utf8'))
        : {};
    if (args.has('--core')) {
        const configured = options.heroOptions?.connectionToCore;
        const connection = typeof configured === 'object' && configured && !('transport' in configured)
            ? configured
            : {};
        options.heroOptions = {
            ...options.heroOptions,
            connectionToCore: {
                ...connection,
                host: String(args.get('--core')),
                authToken: connection.authToken ?? process.env.HERO_CORE_AUTH_TOKEN,
            },
        };
    }
    if (args.has('--http')) {
        const { url, close } = await (0, httpServer_1.default)({
            ...options,
            // startHttpServer refuses a missing or short token
            token: process.env.HERO_MCP_TOKEN ?? '',
            port: args.has('--port') ? Number(args.get('--port')) : 8931,
            host: args.has('--host') ? String(args.get('--host')) : '127.0.0.1',
        });
        let closing;
        const shutdown = () => {
            if (closing)
                return;
            closing = close().catch(error => {
                process.stderr.write(String(error) + '\n');
                process.exitCode = 1;
            });
        };
        process.once('SIGTERM', shutdown);
        process.once('SIGINT', shutdown);
        process.stderr.write(`Hero MCP server listening on ${url}\n`);
        return;
    }
    // stdout carries the protocol: send anything else that prints to stderr
    console.log = console.error;
    const { server } = (0, createServer_1.default)(options);
    await server.connect(new stdio_js_1.StdioServerTransport());
}
main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error?.message ?? error}\n`);
    process.exitCode = 1;
});
//# sourceMappingURL=hero-mcp.js.map