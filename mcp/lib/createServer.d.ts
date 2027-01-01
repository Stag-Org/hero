import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import HeroMcpSession, { IHeroMcpOptions } from './HeroMcpSession';
/**
 * An MCP server with Hero's browsing tools, backed by one Hero session (created on first use). Connect it to a
 * transport: one server per MCP client session.
 */
export default function createHeroMcpServer(options?: IHeroMcpOptions): {
    server: McpServer;
    session: HeroMcpSession;
    closeSession: () => Promise<void>;
};
