import * as http from 'http';
import { randomUUID, timingSafeEqual } from 'crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import createHeroMcpServer from './createServer';
import { IHeroMcpOptions } from './HeroMcpSession';

/** The MCP server's options (allowPrivateNetwork defaults to false here) and the transport's. */
export interface IHttpOptions extends IHeroMcpOptions {
  /** Required: clients must send `Authorization: Bearer <token>`. */
  token: string;
  port?: number;
  /** Time after the last HTTP request before reclaiming a session. Defaults to 15 minutes. */
  idleTimeoutMs?: number;
  host?: string;
  /** The path the MCP endpoint answers on. Default /mcp. */
  path?: string;
}

function hasToken(req: http.IncomingMessage, token: string): boolean {
  const header = req.headers.authorization ?? '';
  const [scheme, value] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !value) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(req: http.IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const body = Buffer.concat(chunks).toString();
  return body ? JSON.parse(body) : undefined;
}

/**
 * Serves the MCP tools over Streamable HTTP. Every request needs the bearer token; each MCP session gets its own
 * Hero session, closed when the MCP session ends.
 */
export default async function startHttpServer(
  options: IHttpOptions,
): Promise<{ server: http.Server; url: string; close: () => Promise<void> }> {
  if (!options.token || options.token.length < 16) {
    throw new Error('The HTTP transport needs a token of at least 16 characters (HERO_MCP_TOKEN).');
  }
  const path = options.path ?? '/mcp';
  const timers = new Map<StreamableHTTPServerTransport, NodeJS.Timeout>();
  const transports = new Map<string, StreamableHTTPServerTransport>();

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
      const sessionId = req.headers['mcp-session-id'] as string;
      const body = req.method === 'POST' ? await readJson(req) : undefined;
      let transport = sessionId ? transports.get(sessionId) : undefined;

      if (!transport) {
        if (sessionId || req.method !== 'POST' || !isInitializeRequest(body)) {
          res.writeHead(400, { 'content-type': 'application/json' }).end(
            JSON.stringify({
              jsonrpc: '2.0',
              error: { code: -32000, message: 'No valid MCP session: initialize first.' },
              id: null,
            }),
          );
          return;
        }
        // remote clients don't reach this machine's or its network's services unless the operator allows it
        const { server: mcpServer } = createHeroMcpServer({
          ...options,
          allowPrivateNetwork: options.allowPrivateNetwork ?? false,
        });
        const newTransport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: id => {
            transports.set(id, newTransport);
          },
        });
        newTransport.onclose = () => {
          clearTimeout(timers.get(newTransport));
          timers.delete(newTransport);
          if (newTransport.sessionId) transports.delete(newTransport.sessionId);
          void mcpServer.close();
        };
        await mcpServer.connect(newTransport);
        transport = newTransport;
      }
      const active = transport;
      clearTimeout(timers.get(active));
      timers.set(
        active,
        setTimeout(() => {
          if (active.sessionId) transports.delete(active.sessionId);
          timers.delete(active);
          void active.close().catch(() => null);
        }, options.idleTimeoutMs ?? 900000).unref(),
      );
      await active.handleRequest(req, res, body);
    } catch (error) {
      if (!res.headersSent) res.writeHead(500).end(String((error as Error)?.message ?? error));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', resolve);
  });
  const address = server.address() as { port: number; address: string };
  const host = address.address.includes(':') ? `[${address.address}]` : address.address;
  return {
    server,
    url: `http://${host}:${address.port}${path}`,
    async close() {
      for (const transport of transports.values()) await transport.close().catch(() => null);
      await new Promise(resolve => server.close(resolve));
    },
  };
}
