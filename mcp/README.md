# Hero MCP server

`@stag-org/hero-mcp` lets an AI agent browse with Hero: Hero's browser identity, TLS and network layer,
human-like input, and pages turned into text a model can read cheaply. It speaks the
[Model Context Protocol](https://modelcontextprotocol.io), so any MCP client (Claude Code, Claude
Desktop, Cursor, an agent framework) can use it.

It is built only on Hero's client API, so it can't do anything a Hero script couldn't, and its page
reading runs in Hero's isolated world: the website can't see it, and no extra DevTools domain is
switched on.

## Tools

| Tool                      | What it does                                                                                                                                                                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `navigate`                | Open a URL. Returns the title and URL.                                                                                                                                                                                                             |
| `back`                    | Go back one page.                                                                                                                                                                                                                                  |
| `snapshot`                | An outline of the visible page: landmarks, headings, text and every control with a `ref`. Pass a `ref` to outline one part. Size-capped.                                                                                                           |
| `read_markdown`           | The page's main content as Markdown (headings, lists, tables, links, code). `fullPage` keeps navigation and footers.                                                                                                                               |
| `click`                   | Click a `ref` with Hero's human-like mouse movement.                                                                                                                                                                                               |
| `type`                    | Click a field, replace its text, optionally press Enter (`submit`).                                                                                                                                                                                |
| `select`                  | Choose an option of a `<select>` by value or text, with the keyboard so the page sees trusted events. Where the arrow keys don't change a select (Chrome on macOS), it sets the option by script and says so: the page then sees untrusted events. |
| `scroll`                  | Scroll a screen up or down, or scroll a `ref` into view.                                                                                                                                                                                           |
| `wait_for`                | Wait for text, a `ref`, or a navigation.                                                                                                                                                                                                           |
| `screenshot`              | PNG of the viewport.                                                                                                                                                                                                                               |
| `list_tabs`, `switch_tab` | Tabs a page opened.                                                                                                                                                                                                                                |
| `get_cookies`             | Cookies of the current page.                                                                                                                                                                                                                       |
| `close`                   | Close the browser session; the next call starts a new one.                                                                                                                                                                                         |
| `evaluate`                | Only when the operator sets `allowJavaScript`: an expression in the isolated world.                                                                                                                                                                |

A `ref` is Hero's node id for the element. It stays valid while the element is on the page, also when
other parts of the page change, and a stale one is refused with "Take a new snapshot".

A snapshot looks like this:

```
Page: Sign in (https://example.com/login)
4 elements with a ref.

- navigation
  - link "Home" [ref=8] href="/"
- main
  - heading "Sign in" [level=1]
  - form
    - textbox "Email" [ref=16]
    - checkbox "Remember me" [ref=17] unchecked
    - button "Sign in" [ref=20]
```

## Run it

Install from GitHub Packages (see the repository README for the `.npmrc` line), then:

```bash
pnpm exec hero-mcp                     # stdio, with a Hero Core in the same process
pnpm exec hero-mcp --core localhost:1818   # set HERO_CORE_AUTH_TOKEN for this Core first
HERO_MCP_TOKEN=$(openssl rand -hex 24) pnpm exec hero-mcp --http --port 8931   # Streamable HTTP at /mcp
```

Claude Code:

```bash
claude mcp add hero -- pnpm --dir /path/to/your/project exec hero-mcp --config /path/to/hero-mcp.json
```

Claude Desktop (`claude_desktop_config.json`), or any client that starts stdio servers:

```json
{
  "mcpServers": {
    "hero": {
      "command": "pnpm",
      "args": [
        "--dir",
        "/path/to/your/project",
        "exec",
        "hero-mcp",
        "--config",
        "/path/to/hero-mcp.json"
      ]
    }
  }
}
```

The HTTP transport refuses any request without `Authorization: Bearer <HERO_MCP_TOKEN>` (at least 16
characters) and listens on 127.0.0.1 unless you pass `--host`. Each MCP session gets its own Hero
session, closed when the MCP session ends. Over HTTP the agent can't open private network addresses
unless you set `allowPrivateNetwork` (see below).

## Configuration (operator only)

The model can't change any of this. `--config` takes a JSON file:

```json
{
  "heroOptions": {
    "upstreamProxyUrl": "http://user:pass@proxy.example:8080",
    "locale": "en-GB",
    "blockAds": true
  },
  "allowDomains": ["example.com"],
  "denyDomains": ["accounts.example.com"],
  "allowPrivateNetwork": false,
  "maxPages": 50,
  "maxSnapshotChars": 15000,
  "maxMarkdownChars": 40000,
  "allowJavaScript": false,
  "timeoutMs": 30000
}
```

- `heroOptions`: any Hero create option (proxy, user profile, locale, timezone, `blockAds`...).
- `allowDomains` / `denyDomains`: a domain matches itself and its subdomains, compared without case,
  without a trailing dot and in punycode. They apply to `navigate` and where its redirects end, to
  `back`, to navigations a click or a key causes (the tab goes back and the tool returns an error), to
  new tabs (closed), to `switch_tab`, and to a page that navigates by itself. A tool that finds its tab
  on a page they don't allow returns an error instead of the page, and replaces the tab with a blank
  one. Only http and https pages are allowed.
- `allowPrivateNetwork`: whether the agent may open loopback, private, link-local and cloud metadata
  addresses (`127.0.0.1`, `10.0.0.0/8`, `192.168.0.0/16`, `169.254.169.254`, `fd00::/8`...) and local
  names (`localhost`, `*.local`, `*.internal`, names without a dot). Default `false` with `--http` and
  `startHttpServer`, `true` otherwise. Like the domain rules, it applies to the pages the agent opens,
  by the host in their URL: to keep a page's frames and requests, or public names that resolve to
  private addresses, off your network, also restrict the network the server runs in.
- `maxPages`: top-level page loads one session may make.

## From code

```js
const { createHeroMcpServer, startHttpServer } = require('@stag-org/hero-mcp');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');

const { server } = createHeroMcpServer({ allowDomains: ['example.com'], maxPages: 20 });
await server.connect(new StdioServerTransport());
```

`htmlToMarkdown`, `pageHtmlScript` and `snapshotScript` are exported for use in your own Hero scripts:
`await hero.getJsValue(`${snapshotScript}({ maxChars: 15000 })`)`.
