#!/usr/bin/env node
import * as Fs from 'fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import createHeroMcpServer from '../lib/createServer';
import startHttpServer from '../lib/httpServer';
import { IHeroMcpOptions } from '../lib/HeroMcpSession';

const usage = `Usage: hero-mcp [--config <file.json>] [--core <host:port>] [--http [--port 8931] [--host 127.0.0.1]]

Serves Hero's browsing tools over MCP. stdio by default (for a local MCP client); --http serves
Streamable HTTP at /mcp and needs HERO_MCP_TOKEN (clients send "Authorization: Bearer <token>").

  --config  JSON with heroOptions, allowDomains, denyDomains, allowPrivateNetwork, maxPages,
            maxSnapshotChars, maxMarkdownChars, allowJavaScript, timeoutMs.
  --core    Use a running Hero Core. Set HERO_CORE_AUTH_TOKEN or configure connectionToCore.authToken.`;

async function main(argv: string[]): Promise<void> {
  const args = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i += 1) {
    const [name, ...parts] = argv[i].split('=');
    const inline = parts.length ? parts.join('=') : undefined;
    const next = argv[i + 1];
    if (inline !== undefined) args.set(name, inline);
    else if (next && !next.startsWith('--')) {
      args.set(name, next);
      i += 1;
    } else args.set(name, true);
  }
  if (args.has('--help') || args.has('-h')) {
    process.stderr.write(`${usage}\n`);
    return;
  }

  const options: IHeroMcpOptions = args.has('--config')
    ? JSON.parse(Fs.readFileSync(String(args.get('--config')), 'utf8'))
    : {};
  if (args.has('--core')) {
    const configured = options.heroOptions?.connectionToCore;
    const connection =
      typeof configured === 'object' && configured && !('transport' in configured)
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
    const { url, close } = await startHttpServer({
      ...options,
      // startHttpServer refuses a missing or short token
      token: process.env.HERO_MCP_TOKEN ?? '',
      port: args.has('--port') ? Number(args.get('--port')) : 8931,
      host: args.has('--host') ? String(args.get('--host')) : '127.0.0.1',
    });
    let closing: Promise<void> | undefined;
    const shutdown = (): void => {
      if (closing) return;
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
  const { server } = createHeroMcpServer(options);
  await server.connect(new StdioServerTransport());
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(`${error?.message ?? error}\n`);
  process.exitCode = 1;
});
