#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
// eslint-disable-next-line import/no-unresolved -- resolved through the SDK's package exports
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const createServer_1 = require("../lib/createServer");
const httpServer_1 = require("../lib/httpServer");
const usage = `Usage: hero-mcp [--config <file.json>] [--core <host:port>] [--http [--port 8931] [--host 127.0.0.1]]

Serves Hero's browsing tools over MCP. stdio by default (for a local MCP client); --http serves
Streamable HTTP at /mcp and needs HERO_MCP_TOKEN (clients send "Authorization: Bearer <token>").

  --config  JSON with heroOptions, allowDomains, denyDomains, allowPrivateNetwork, maxPages,
            maxSnapshotChars, maxMarkdownChars, allowJavaScript, timeoutMs.
  --core    Use a running Hero Core (ws host) instead of starting one in this process.`;
async function main(argv) {
    const args = new Map();
    for (let i = 0; i < argv.length; i += 1) {
        const [name, inline] = argv[i].split('=');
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
        options.heroOptions = { ...options.heroOptions, connectionToCore: String(args.get('--core')) };
    }
    if (args.has('--http')) {
        const { url } = await (0, httpServer_1.default)({
            ...options,
            // startHttpServer refuses a missing or short token
            token: process.env.HERO_MCP_TOKEN ?? '',
            port: args.has('--port') ? Number(args.get('--port')) : 8931,
            host: args.has('--host') ? String(args.get('--host')) : '127.0.0.1',
        });
        process.stderr.write(`Hero MCP server listening on ${url}\n`);
        return;
    }
    // stdout carries the protocol: send anything else that prints to stderr
    // eslint-disable-next-line no-console
    console.log = console.error;
    const { server } = (0, createServer_1.default)(options);
    await server.connect(new stdio_js_1.StdioServerTransport());
}
main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error?.message ?? error}\n`);
    process.exitCode = 1;
});
//# sourceMappingURL=hero-mcp.js.map