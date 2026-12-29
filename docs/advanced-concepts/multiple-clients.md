# Running Core for More Than One Client

Core runs Chrome, stores session data and loads plugins on the machine where it runs. When your script and Core run in one process, or Core only accepts connections from your own scripts, every client is you. When Core accepts connections from other processes, machines, teams or a CI system, each connection is a client that Core should not trust with more than its own sessions.

Core's defaults assume clients are not all trusted. Each default below has an operator switch for deployments where they are.

## Defaults

| Default | What it means | Operator switch |
| --- | --- | --- |
| Core loads only the plugins registered on it | A client cannot make Core load (`require`) a module by name or path. A client plugin that needs a Core plugin works once that Core plugin is registered with `HeroCore.use()`. See [Core Plugins](../plugins/core-plugins.md#dynamic-plugin-loading). | `HeroCore.allowDynamicPluginLoading = true` |
| A session answers only the connection that created it | Another connection cannot send commands to the session, resume it, read its data or create a session with its `sessionId`, unless it presents the session's [token](../basic-client/hero.md#sessionToken) as `resumeSessionToken`, `replaySessionToken` or `sessionToken`. A [trusted connection](#a-connection-in-your-own-process) may create a session with a stored session's `sessionId` without its token; the other checks apply to it too. | `HeroCore.allowSessionAccessFromAnyConnection = true` |
| Session databases stay in Core's data directory | A `sessionDbDirectory` is resolved inside Core's `dataDir`, also when a session resumes, and a directory outside it is refused. | `HeroCore.allowSessionDbDirectoryOutsideDataDir = true` |
| Core decides how Chrome launches | A client cannot set the session options that choose what Core launches or how: `browserEngine` (or an `executablePath` or `launchArguments`), `proxyPort`, `noChromeSandbox`, `useRemoteDebuggingPort` and `allowExternalDriver`. A session that sets one is refused. A resumed session keeps the launch options it was created with. Settings made where Core runs, such as `ULX_NO_CHROME_SANDBOX`, still apply. A [trusted connection](#a-connection-in-your-own-process) skips this check. | `HeroCore.allowClientLaunchOptions = true` |
| A tab opens only web pages | `goto`, and the storage origins of a restored `userProfile`, take `http:`, `https:`, `data:` and `about:blank` URLs. Other schemes, such as `file:`, are refused. This applies to trusted connections too, since a script can open links it read from web pages. | `HeroCore.allowAnyNavigationScheme = true` |
| Session ids are checked | A client-provided `sessionId` must be 6 to 64 characters of `a-z`, `A-Z`, `0-9`, `-` and `_`. | none |
| Clients share Core's limit on concurrent sessions | A client's `maxConcurrency` limits its own sessions only. Core's limit is `maxConcurrentClientCount`, set where Core starts. | none |
| Proxy passwords are not stored | The password in an `upstreamProxyUrl` is replaced with `redacted` in the stored session record, in `hero.meta` and in logs. A script that resumes a session from its stored record passes `upstreamProxyUrl` again. | none |
| Website certificates are verified | See [Website Certificates](../overview/configuration.md#website-certificates). | `allowInsecureCertificates` per session, or `ULX_MITM_ALLOW_INSECURE=true` |

Set the switches where Core starts, before any client connects: in code, or with their environment variables (`ULX_ALLOW_DYNAMIC_PLUGIN_LOADING`, `ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION`, `ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR`, `ULX_ALLOW_CLIENT_LAUNCH_OPTIONS`, `ULX_ALLOW_ANY_NAVIGATION_SCHEME` and `ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR`), which Core reads when its module loads. A value set in code wins. `hero-core start` and the Docker service only take the environment variables. See [Operator switches](../overview/configuration.md#operator-switches).

## Serving Core over the network

`CoreServer` serves a Core over WebSockets and checks every connection:

- A client must send the shared `authToken`. Connections without it are refused with HTTP 401.
- A connection that comes from a web page (it carries an `Origin` header) is refused with HTTP 403, unless its origin is in `allowedOrigins`. This stops a web page in a browser on the same network from driving Core.
- A message larger than `maxPayloadBytes` (default 16 MB) closes the connection.
- It listens on `127.0.0.1` unless you pass another `host`.

```js
import HeroCore, { CoreServer } from '@stag-org/hero-core';

const core = new HeroCore();
const server = new CoreServer(core, {
  authToken: process.env.HERO_CORE_AUTH_TOKEN, // at least 16 characters
  host: '0.0.0.0',
  port: 1818,
});
const address = await server.listen();
```

A client passes the same token:

```js
import Hero from '@stag-org/hero';

const hero = new Hero({
  connectionToCore: { host: 'core.internal:1818', authToken: process.env.HERO_CORE_AUTH_TOKEN },
});
```

The [Docker Service](./docker-service.md) is a `CoreServer` ready to run in a container.

`CoreServer` does not encrypt traffic. Across a network you do not control, put it behind TLS (for example the Nginx setup in [Deployment](./deployment.md#secure-deployment-via-nginx-ssl-and-basic-auth)) or a private network.

If you attach Core to your own WebSocket server instead, add the same checks there: authenticate each connection before calling `core.addConnection()`, refuse unexpected `Origin` headers, and set a `maxPayload`.

## A connection in your own process

When your script runs Core in its own process and connects to it through a `TransportBridge`, the client and Core are one program. Add that connection with `{ trusted: true }`:

```js
import HeroCore from '@stag-org/hero-core';
import Hero, { ConnectionToHeroCore } from '@stag-org/hero';
import { TransportBridge } from '@stag-org/net';

const core = new HeroCore();
const bridge = new TransportBridge();
core.addConnection(bridge.transportToClient, { trusted: true });
const hero = new Hero({ connectionToCore: new ConnectionToHeroCore(bridge.transportToCore) });
```

A trusted connection skips the defaults whose row above says so. `@stag-org/hero-playground` and the MCP server's own Core (`hero-mcp` without `--core`) add their connections this way.

Only the code that adds a connection can make it trusted. `CoreServer` never does, and Core does not infer it from the transport's class or a loopback address: a bridge can relay network traffic, and a reverse proxy makes remote clients look local. Leave `trusted` unset for a connection that carries another program's messages.
