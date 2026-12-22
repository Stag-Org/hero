# MCP Server

`@stag-org/hero-mcp` lets an AI agent browse with Hero. It speaks the [Model Context Protocol](https://modelcontextprotocol.io), so any MCP client (Claude Code, Claude Desktop, Cursor, an agent framework) can drive a Hero session: with Hero's browser identity, TLS and network layer, human-like input, and pages turned into text a model can read cheaply.

It is built only on Hero's client API, so it can do nothing a Hero script couldn't. It reads pages in Hero's isolated world, so the website can't see it.

## Tools

- `navigate`, `back`: open a URL, or go back a page.
- `snapshot`: an outline of the visible page (landmarks, headings, text) in which every control has a `ref`, Hero's node id for it.
- `read_markdown`: the page's main content as Markdown.
- `click`, `type`, `select`, `scroll`: act on a `ref` with Hero's human-like mouse and keyboard.
- `wait_for`: wait for text, a `ref` or a navigation.
- `screenshot`, `list_tabs`, `switch_tab`, `get_cookies`, `close`.
- `evaluate`: an expression in the isolated world, only when the operator allows JavaScript.

## Run it

```bash
pnpm exec hero-mcp                         # stdio, with a Hero Core in the same process
pnpm exec hero-mcp --core localhost:1818   # use a Hero Core you already run
HERO_MCP_TOKEN=$(openssl rand -hex 24) pnpm exec hero-mcp --http --port 8931   # HTTP at /mcp
```

Over HTTP, every request needs `Authorization: Bearer <HERO_MCP_TOKEN>`, the server listens on 127.0.0.1 unless you pass `--host`, and private network addresses are refused unless the operator allows them. Each MCP session gets its own Hero session.

The operator's configuration file (`--config`) limits which domains the agent may open, how many pages and how much text it may read, and whether `evaluate` is available. The [package README](https://github.com/Stag-Org/hero/blob/main/mcp/README.md) lists every setting and shows how to add the server to Claude Code and Claude Desktop.

## Page-to-Markdown in your own scripts

The page readers the server uses are exported for any Hero script:

```js
const { snapshotScript, pageHtmlScript, htmlToMarkdown } = require('@stag-org/hero-mcp');

const outline = await hero.getJsValue(`${snapshotScript}({ maxChars: 15000 })`);
```

`createHeroMcpServer` and `startHttpServer` start the server from code; see the package README.
