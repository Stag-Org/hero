# Configuration

Configuration variables can be defined at a few levels:

- `Hero` At an instance level, configured via [new Hero()](../basic-client/hero.md#constructor).
- `Connection` At a connection level, which can be configured when creating a new [ConnectionToCore](../advanced-client/connection-to-core.md#configuration).
- `Core` At an internal level, using the `@stag-org/hero-core` module of Hero. This must be run in the environment where your Browser Engine(s) and `@stag-org/hero-core` module are running. If you're running remote, this will be your server.

The internal `@stag-org/hero-core` module can receive several configuration options on [start](#core-start), or when a new [connection](../advanced-client/connection-to-core.md) is established.

### Connection To Core <div class="specs"><i>Hero</i></div>

The [ConnectionToCore](../advanced-client/connection-to-core.md) to be used by one or more [Hero](../basic-client/hero.md) instances.

All [configurations](../advanced-client/connection-to-core.md#configuration) accept both an `options` object and a [`ConnectionToCore`](../advanced-client/connection-to-core.md) instance.

Without `connectionToCore`, Hero connects to the Core named by the environment variable `HERO_CORE_HOST` (for example `core.example.com:443`), sending `HERO_CORE_AUTH_TOKEN` as its `authToken` unless the code gives one. Options in code come first, then these variables, then a Core registered on this machine for a compatible version. The [Docker Service](../advanced-concepts/docker-service.md) is a Core to use this way.

### Max Concurrent Heroes Count <div class="specs"><i>Core</i></div>

Limit concurrent Heroes operating at any given time across all [connections](../advanced-client/connection-to-core.md) to a "Core". Defaults to `10`.

Configurable via [`Core.start()`](#core-start), where Core runs. A [`ConnectionToCore`](../advanced-client/connection-to-core.md#configuration)'s `maxConcurrency` limits only the Heroes of that connection: it does not change Core's limit.

### Data Dir <div class="specs"><i>Connection</i><i>Core</i></div> {#data-dir}

Configures the storage location for files created by Core.

- Session Databases
- Man-in-the-middle network certificates

`Environmental variable`: `ULX_DATA_DIR=/your-absolute-dir-path`

Configurable via [`Core.start()`](#core-start) or the first [`ConnectionToCore`](../advanced-client/connection-to-core.md).

### Disable Session Persistence <div class="specs"><i>Core</i><i>Hero</i></div>

Configuration to disable session persistence. This will instruct Hero to clean up sessions AFTER they are closed.

Configurable as a Hero Core option via [`Core.start({ disableSessionPersistence: true })`](#core-start) or [Hero](../basic-client/hero.md) instances via `sessionPersistence: false`.

`Environmental variable`: `ULX_DISABLE_SESSION_PERSISTENCE=true`

### Blocked Resource Types <div class="specs"><i>Connection</i><i>Hero</i></div> {#blocked-resources}

One of the best ways to optimize Hero's memory and CPU is setting `blockedResourceTypes` to block resources you don't need. The following are valid options.

<p class="show-table-header show-bottom-border minimal-row-height"></p>

| Options             | Description                                                             |
| ------------------- | ----------------------------------------------------------------------- |
| `JsRuntime`         | Executes JS in webpage. Requires `AwaitedDOM`.                          |
| `BlockJsResources`  | Blocks all referenced script assets.                                    |
| `BlockCssResources` | Blocks all referenced CSS assets.                                       |
| `BlockImages`       | Blocks all referenced images on page.                                   |
| `BlockFonts`        | Blocks all referenced fonts on page.                                    |
| `BlockIcons`        | Blocks all referenced icons on page.                                    |
| `BlockMedia`        | Blocks all referenced media on page.                                    |
| `BlockAssets`       | Shortcut for `BlockJsResources`, `BlockCssResources` and `BlockImages`. |
| `All`               | Blocks all of the resources above. Only retrieves window.response.      |
| `None`              | No assets are blocked. `default`                                        |

As you'll notice above, some features are dependent on others and therefore automatically enable other features.

Setting an empty array is the same as setting to `None`.

### Blocked Urls<div class="specs"><i>Connection</i><i>Hero</i></div> {#blocked-urls}

Similar to [`Blocked Resource Types`](#blocked-resources), this allows you to block resources
from being loaded. Instead of focusing on the type of resource we are focussing on the url instead.

Wild cards can be used as well.

Examples:

```
http://example.com
example.com
*.example.com
*example.com
```

### Block Ads <div class="specs"><i>Connection</i><i>Hero</i></div> {#block-ads}

`blockAds` blocks ad, tracker and analytics requests with filter lists in EasyList syntax, before they
reach the network. It is off by default. Blocked requests never reach the website or your upstream
proxy, so pages load faster, metered proxies cost less and session databases are smaller.

```js
const hero = new Hero({ blockAds: true }); // EasyList and EasyPrivacy

const hero2 = new Hero({
  blockAds: {
    lists: ['easylist', 'https://example.com/my-filters.txt'],
    allow: ['cdn.example.com/player.js', /\/consent\//], // never blocked
  },
});
```

**Download the lists first.** Hero ships no filter lists (they are large, change daily and carry their
own licences), and a session never downloads them. Run this where Core runs, before the first session
that blocks ads:

```bash
pnpm add @stag-org/ad-blocker-plugin  # expose the CLI in the project running Core
pnpm exec hero-ad-blocker update                       # EasyList and EasyPrivacy
pnpm exec hero-ad-blocker update easylist https://example.com/my-filters.txt
pnpm exec hero-ad-blocker update --data-dir /var/hero  # if Core's dataDir is not ULX_DATA_DIR
```

The command saves the lists in `<dataDir>/ad-blocker` and compiles them. Run it once for each set of
`lists` your sessions use, and again whenever you want newer lists. Set
`ULX_AD_BLOCK_REFRESH_HOURS` (or `AdBlockerCorePlugin.refreshHours`) to have Core download them again
in the background when they are older than that; it is off by default, so Core makes no requests of
its own. A session that sets `blockAds` when its lists are missing fails to start, with the command
to run.

**What is matched.** Network rules only: host and path patterns, `$third-party`, `$domain`, resource
types and `@@` exceptions. The first party is the page the request came from, taken from its
`Referer`, `Origin` and `Sec-Fetch-Site` headers. Element-hiding (cosmetic) rules and scriptlets are
not applied. The page itself is never blocked, and neither are documents loaded over plain `http:`
(Chrome sends them without the headers that tell a page from an iframe).

**What gets recorded.** A blocked resource keeps `resource.blockedBy`, the list line that matched, so
you can see why something is missing.

**What a page can notice.** A blocked request fails the way it does in a browser with a content
blocker: the connection closes (or the HTTP/2 stream is reset) without a response, so a `<script>` or
`<img>` fires `onerror` and `fetch` rejects. Many real visitors run a content blocker, so this alone is
ordinary, and some sites check for it (an "ad blocker detected" wall). Leave `blockAds` off where a
site treats blocked ads differently, or `allow` the script it checks. Unlike
[`blockedResourceUrls`](#blocked-urls), which answers with an empty `200`, nothing here pretends a
resource loaded.

The blocking runs in Core's MITM proxy, so it covers requests from workers and
[`hero.request`](../advanced-concepts/http-requests.md) too, and it needs the MITM (it does nothing with
`disableMitm`).

### Page Console <div class="specs"><i>Connection</i><i>Hero</i></div> {#page-console}

`pageConsole` reports each page's own console messages (`console.log`, `console.error` and the rest). It
is off by default.

```js
const hero = new Hero({ pageConsole: true });
await hero.activeTab.on('console', ({ type, message, location }) => {
  console.log(`page ${type}: ${message} (${location})`);
});
```

Each message also goes into the session's page logs, which Hero's own logs show as `Window.console`.

**Turning it on can get a session detected.** It switches on Chrome's Console domain, which a real
browser never has. Chrome then hands every console message of the page to Hero. Seven probes run on
Chrome 158 (#41) found no way for a page to tell, but the same kind of switch, the Runtime domain,
gives automation away: a page logs an object whose getters run when Chrome reads it. One Chrome change
could make the Console domain do the same. Use `pageConsole` while you build or debug a script, or
against sites that don't look for automation, and leave it off where being detected matters.

**What a message holds.** `type` is `log`, `warning`, `error`, `info` or `debug`. `message` is the
text Chrome formats from the arguments, so an object shows as `[object Object]`: log
`JSON.stringify(value)` to see its content. `location` is the document or script and the place in it,
as `url:line:column`. `frameId` is the frame showing that document, or the main frame when Chrome
names a script no frame shows. Messages from out-of-process iframes (iframes from another site, which
Chrome runs in their own process) and from workers are not reported.

### Page Errors <div class="specs"><i>Connection</i><i>Hero</i></div> {#page-errors}

`pageErrors` records the uncaught errors and unhandled rejections of each page and its workers in the
session's page logs, as `events.page-error`. Hero's own logs show them as `Window.pageError`. It is off by
default.

```js
const hero = new Hero({ pageErrors: true });
```

**Turning it on can get a session detected.** It switches on Chrome's Runtime domain, which a page can
notice: Chrome then formats the errors a page logs, and the page can see that happen. The default browser
emulator also stops hiding its own errors from the page, because Chrome doesn't report hidden ones. Use it
while you build or debug a script.

### Unpacked Extensions <div class="specs"><i>Connection</i><i>Hero</i><i>Core</i></div> {#extensions}

`extensions` loads unpacked Chrome extensions (folders that hold a `manifest.json`) into the
session's browser. Their content scripts run in the session's pages and their service workers run in
the browser, the same as a user who installed them.

```js
const hero = new Hero({ extensions: ['extensions/my-extension'] });
```

**Where the folders can be.** Paths are resolved against Core's [dataDir](#data-dir) and must be
inside it, because an extension runs code in the browser on the machine running Core. Copy the
folders there, or have the operator set `HeroCore.allowExtensionsOutsideDataDir = true` when every
client that connects to Core is trusted with its file system. A folder outside the dataDir, or one
without a `manifest.json`, fails session creation.

**What it costs.** An extension runs in every context of its browser, so sessions only share a browser
with sessions that load exactly the same extensions. Each different set of extensions starts its own
Chrome. Hero loads them through DevTools (`Extensions.loadUnpacked`, with `enableInIncognito` so they
run in each session's own browser context), since Chrome 137 ignores the `--load-extension` flag.
It works with `useRemoteDebuggingPort` and `allowExternalDriver` too. It needs Chrome 146 or newer:
older Chrome can't run an extension in a session's browser context, so a session with extensions fails
to start there. Packed `.crx` files and Chrome Web Store installs are not supported: unpack the
extension first.

**What a page can notice.** Everything the extension does: elements its content scripts add, its
`web_accessible_resources` (pages probe for known extension ids this way) and the requests it sends.
Hero also starts Chrome with `--enable-unsafe-extension-debugging` when a session loads extensions; a
page can't read Chrome's flags, but load only the extensions you need.

### Intercepted Resources

This allows you to intercept resources and modify them before they are loaded. This is useful for modifying the response of a request.

```js
const hero = new Hero({
  interceptedResources: [
    {
      url: 'https://example.com',
      body: '<div>Hello World!</div>',
    },
  ],
});

const heroStatus = new Hero({
  interceptedResources: [
    {
      url: 'https://example.com',
      statusCode: 404,
    },
  ],
});

const heroHeaders = new Hero({
  interceptedResources: [
    {
      url: 'https://example.com',
      headers: [
        {
          name: 'Content-Type',
          value: 'text/html',
        },
      ],
    },
  ],
});
```

### User Profile <div class="specs"><i>Connection</i><i>Hero</i></div>

A user profile stores and restores Cookies, DOM Storage and IndexedDB records for an Hero. NOTE: the serialized user profile passed into an Hero instance is never modified. If you want to update a profile with changes, you should re-export and save it to the format you're persisting to.

```js
const rawProfileJson = fs.readFileSync('profile.json', 'utf-8');
const profile = JSON.parse(rawProfileJson); // { cookies: { sessionId: 'test' }}

const hero = new Hero({ userProfile: profile });
const latestUserProfile = await hero.exportUserProfile();
// { cookies, localStorage, sessionStorage, indexedDBs }

await hero.goto('http://example.com');

const latestUserProfile = await hero.exportUserProfile();

fs.writeFileSync('profile.json', JSON.stringify(latestUserProfile, null, 2));
```

### Upstream Proxy Url <div class="specs"><i>Hero</i></div>

Configures a proxy url to route traffic through for a given Hero. This function supports two types of proxies:

- `Socks5` - many VPN providers allow you to use a socks5 configuration to send traffic through one of their VPNs behind the scenes. You can pass any required username and password through the `UserInfo` portion of the url, e.g., `socks5://username:password@sockshost.com:1080`.
- `Http` - an http proxy will create secure TLS socket to an upstream server using the HTTP connect verb. Services like [luminati](https://luminati.io) provide highly configurable Http proxies that can route traffic from various geographic locations and "grade" of IP - ie, consumer IP vs datacenter.

An upstream proxy url should be a fully formatted url to the proxy. If your proxy is socks5, start it with `socks5://`, http `http://` or `https://` as needed. An upstream proxy url can optionally include the user authentication parameters in the url. It will be parsed out and used as the authentication.

### Website Certificates <div class="specs"><i>Core</i><i>Hero</i></div> {#website-certificates}

Chrome connects to Hero's proxy, and the proxy connects to the website. The proxy verifies the website's certificate, as Chrome would, against the root certificates of the machine running Core (the system store on Linux, the Keychain on macOS and the certificate store on Windows).

A certificate that is untrusted, expired or issued for another host fails the request:

- `hero.goto()` rejects with a `CertificateError` whose message starts with the Chrome error code, eg `net::ERR_CERT_AUTHORITY_INVALID`, `net::ERR_CERT_DATE_INVALID` or `net::ERR_CERT_COMMON_NAME_INVALID`, and names the host.
- A script, image, `fetch` or other subresource fails to load in the page, as it would in Chrome.

To accept invalid certificates for one session, for example a host you know has a broken certificate, set `allowInsecureCertificates: true` in the [Hero constructor](../basic-client/hero.md#constructor). To accept them for every session, set the environment variable below. Either way, each session that accepts invalid certificates logs a warning. A session's `allowInsecureCertificates` setting wins over the environment variable.

`Environmental variable`: `ULX_MITM_ALLOW_INSECURE=true`

To trust an extra certificate authority (for example a corporate proxy), add it to the root store of the machine running Core. On Linux, you can also point `SSL_CERT_FILE` or `SSL_CERT_DIR` at your certificates.

Up to version 2.0.0-alpha.35, Hero accepted every certificate unless `ULX_MITM_ALLOW_INSECURE=false` was set.

### Recorded Body Size <div class="specs"><i>Core</i></div> {#recorded-body-size}

Core records each request and response body that passes through its proxy, for [resources](../advanced-client/resource.md) (`resource.response.buffer`, `resource.request.postData`), collected resources and Hero Replay. It keeps at most 32 MiB (33554432 bytes) of each body. A larger body still reaches the browser or the website in full, but Core keeps none of it: the resource is marked [bodyTooLargeToRecord](../advanced-client/resource-response.md#bodytoolargetorecord) (or [postDataTooLargeToRecord](../advanced-client/resource-request.md#postdatatoolargetorecord) for a request body), and its body reads as `null`.

`Environmental variable`: `ULX_MITM_MAX_RECORDED_BODY_BYTES=33554432`

Each body that a page is still loading can use up to this much of Core's memory, so raise it with care. `0` records no body that has any content.

### Timezone From IP Address <div class="specs"><i>Core</i></div> {#timezone-from-ip}

Websites can compare the browser's timezone with the location of the IP address a request comes from. By default a session uses the timezone of the machine running Core, which is usually `UTC` on a server, whatever IP address websites see.

Point Core at a local IP database and a session that was not given a `timezoneId` uses the timezone of its public IP address instead. That address is the exit IP of the session's upstream proxy, or the public IP of the host when there is no proxy.

`Environmental variable`: `ULX_GEOIP_DB=/your-absolute-path/GeoLite2-City.mmdb`

- The file is a city database in MaxMind's `.mmdb` format whose records carry a timezone, such as [GeoLite2 City](https://dev.maxmind.com/geoip/geolite2-free-geolocation-data). No database ships with Hero. GeoLite2 is free, but you download it with your own MaxMind account and license key under MaxMind's license.
- The lookup happens on the machine running Core. The only network request is the existing public IP lookup (see `upstreamProxyIpMask` in the [Hero constructor](../basic-client/hero.md#constructor)), and that is skipped when you provide `upstreamProxyIpMask.proxyIp` (or `publicIp` for a session without a proxy).
- The file is read on first use and read again when it changes on disk, so you can refresh it without restarting Core.
- A `timezoneId` you set, or one restored from a user profile, is never replaced.
- A session never fails because of this lookup. If the database is missing, the IP address is not in it, or the lookup takes more than 5 seconds, the session uses the host's timezone and logs a warning.
- With a rotating proxy, the lookup can leave through a different exit IP than later requests. Use a sticky proxy session if the two must match.

Add a network database to let the [proxy exit check](../PROXY.md#the-exit-check) recognize hosting networks:

`Environmental variable`: `ULX_GEOIP_ASN_DB=/your-absolute-path/GeoLite2-ASN.mmdb`

To use another source, assign your own resolver before creating sessions. Set it to `null` to always use the host's timezone.

```js
const DefaultBrowserEmulator = require('@stag-org/default-browser-emulator').default;

DefaultBrowserEmulator.geoIpResolver = {
  async lookup(ip) {
    return { timezoneId: await myLookup(ip) }; // an IANA name such as America/Chicago
  },
};
```

#### Languages and geolocation from the IP address {#locale-from-ip}

The same lookup can also set a session's languages and geolocation. Both are off by default.

- `localeFromIp: true` gives a session that has no `locale` a language of the country its IP address is in, for example `de-DE,de,en-US,en` for Germany. It affects `navigator.language`, `navigator.languages`, `Intl` formatting and the `Accept-Language` header, in pages, frames and workers. In a country with more than one major language, each session picks one at random, weighted by how many people speak it. **Websites then answer in that language**, so selectors and parsers written for English pages can break.
- `geolocationFromIp: true` gives a session that has no `geolocation` a position within 3 km of its IP address's location. The geolocation permission is not granted: a page sees the usual prompt state, and you can grant the permission when a site needs it. A `geolocation` you set yourself is still granted automatically.

Set them per session in the [Hero constructor](../basic-client/hero.md#constructor), or for every session in Core:

```js
DefaultBrowserEmulator.localeFromIp = true;
DefaultBrowserEmulator.geolocationFromIp = true;
```

They need a resolver that returns `countryCode` (languages) or `latitude` and `longitude` (geolocation). A `locale` or `geolocation` you set, or one restored from a user profile, is never replaced, and a failed or slow lookup leaves the defaults in place. The country languages come from Unicode CLDR (`plugins/default-browser-emulator/lib/CountryLanguages.ts`, generated by `scripts/generateCountryLanguages.ts` in the same package).

### Chrome and storage switches <div class="specs"><i>Core</i></div> {#core-environment}

Core reads these environment variables when it starts. A value a session or Core sets in code wins.

| Variable | Default | Effect |
| --- | --- | --- |
| `ULX_DISABLE_MITM=true` | off | Chrome connects to websites directly instead of through Hero's proxy. Hero's network-level emulation, such as its TLS fingerprint, is then lost. |
| `ULX_DISABLE_GPU=true` | off | Chrome launches with the GPU disabled. |
| `ULX_ENABLE_SQLITE_WAL=true` | off (opt in) | Session and network databases use SQLite's write-ahead log, which writes faster under many sessions at the cost of extra files beside each database. |
| `ULX_SHOW_CHROME=true` | off | Chrome launches headed. See [Display Modes](../advanced-concepts/display-modes.md) and `ULX_DISPLAY_MODE`. |
| `ULX_NO_CHROME_SANDBOX=true` | off | Chrome launches without its sandbox (for containers that can't provide one). |

## Core Configuration

Configuration for Core should be performed before initialization.

### Operator switches <div class="specs"><i>Core</i></div> {#operator-switches}

Core's defaults assume that the clients connecting to it are not all trusted (see [Running Core for More Than One Client](../advanced-concepts/multiple-clients.md)). Each switch below turns one default off for every client. Turn one on only when every client that connects to Core is trusted with what it allows.

| Switch | Environment variable | When on |
| --- | --- | --- |
| `HeroCore.allowClientLaunchOptions` | `ULX_ALLOW_CLIENT_LAUNCH_OPTIONS` | Clients may choose how Core launches Chrome: `browserEngine` (with an `executablePath` or `launchArguments`), `proxyPort`, `noChromeSandbox`, `useRemoteDebuggingPort` and `allowExternalDriver`. |
| `HeroCore.allowAnyNavigationScheme` | `ULX_ALLOW_ANY_NAVIGATION_SCHEME` | A tab opens any URL scheme, such as `file:`, not only `http:`, `https:`, `data:` and `about:blank`. |
| `HeroCore.allowDynamicPluginLoading` | `ULX_ALLOW_DYNAMIC_PLUGIN_LOADING` | Clients may ask Core to load (`require`) plugins by module name or path. |
| `HeroCore.allowSessionDbDirectoryOutsideDataDir` | `ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR` | A `sessionDbDirectory` may be outside Core's [dataDir](#data-dir). |
| `HeroCore.allowExtensionsOutsideDataDir` | `ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR` | A session's [extensions](#extensions) may be outside Core's dataDir. |
| `HeroCore.allowSessionAccessFromAnyConnection` | `ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION` | Any connection may drive, resume or read any session, without its `sessionToken`. |

Each switch is off by default. Core reads the environment variables (`true`, `1` or `yes` turn a switch on; `false`, `0` or `no` keep it off) when its module loads, and a value set in code afterwards wins:

```js
import HeroCore from '@stag-org/hero-core';

HeroCore.allowClientLaunchOptions = true; // whatever ULX_ALLOW_CLIENT_LAUNCH_OPTIONS says
```

`hero-core start` and the Docker service run no code of yours, so set the environment variables where they start:

```bash
ULX_ALLOW_CLIENT_LAUNCH_OPTIONS=true pnpm exec hero-core start
```

For the Docker service, pass them to `docker run` with `-e` (see [Docker Service](../advanced-concepts/docker-service.md#run-it-with-docker-directly)).

A script that runs Core in its own process doesn't need `allowClientLaunchOptions` for its own sessions: it can add its connection as [trusted](../advanced-concepts/multiple-clients.md#a-connection-in-your-own-process).

### Core.start _(options)_ {#core-start}

Update existing settings.

#### **Arguments**:

- options `object` Accepts any of the following:
  - maxConcurrentClientCount `number` defaults to `10`. Limit concurrent Hero sessions running at any given time. A `browserless` session counts against this limit, but not against `maxConcurrentClientsPerBrowser`.
  - maxConcurrentClientsPerBrowser `number` defaults to `10`. Limit concurrent Hero sessions running per Chrome instance at any given time.
  - dataDir `string` defaults to `os.tmpdir()/.ulixee`. Directory to store session databases and mitm certificates.
  - defaultUnblockedPlugins `IAgentPluginClass[]`. A list of [Unblocked Plugin](https://github.com/Stag-Org/hero/tree/main/specification) classes to be installed by default in new Agents.

#### **Returns**: `Promise`
