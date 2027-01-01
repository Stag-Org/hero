import * as http from 'http';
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
/**
 * Serves the MCP tools over Streamable HTTP. Every request needs the bearer token; each MCP session gets its own
 * Hero session, closed when the MCP session ends.
 */
export default function startHttpServer(options: IHttpOptions): Promise<{
    server: http.Server;
    url: string;
    close: () => Promise<void>;
}>;
