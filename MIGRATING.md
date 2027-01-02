# Migrating from Ulixee Hero

This repository is Stag-Org's fork of [ulixee/hero](https://github.com/ulixee/hero). This page lists
every change a Hero user or operator will notice when moving from Ulixee's Hero to this fork, in
three parts:

1. [Breaking changes](#breaking-changes): what you must change, with before and after code and how
   to get the old behaviour back.
2. [New features](#new-features).
3. [Fixes](#fixes).

**Baseline.** "Ulixee Hero" means the `@ulixee/*` packages at `2.0.0-alpha.34` and ulixee/hero
`main` at `9f89f92` (2026-05-16), which is still Ulixee's latest commit. The fork starts from that
commit.

**Versions.** Each item says where it first appears:

- **`2.0.0-alpha.35`** (2026-12-11): `@stag-org` packages on GitHub Packages, Node 20+, Chrome 143,
  Chrome 155 TLS ClientHello.
- **`2.0.0-alpha.36`** (2026-12-13): Chrome 158 default, certificate verification, stricter Core
  defaults, proxy pool, timezone from IP, real GPUs, coherent client hints.
- **`2.0.0-alpha.37`** (2026-12-15): JavaScript runs in the isolated world by default, fewer launch
  flags, device screens, `hero.request`, challenge pages, languages from IP, virtual display mode,
  HTTP/2 priority like Chrome, stealth fixes.
- **`2.0.0-alpha.38`** (2026-12-20): ad blocking, MCP server, unpacked extensions, native mode,
  Patchright or Puppeteer on a session's browser, Hero Core as a Docker service and
  `hero-core start`, `@stag-org/awaited-dom`, `@stag-org` Chrome packages only, pnpm, strict types,
  media answers and worker objects of the emulated machine, fixes from the December code review.
- **`2.0.0-alpha.39`** (2026-12-21): Core decides how Chrome launches, tabs open only web pages,
  a stored session's id needs its token, Core's own session limit, operator switches from the
  environment, trusted in-process connections, checked MITM socket downloads, sessions that fail
  to start are released, the claimed system's fonts on Linux, fixes from the December code review.
- **`2.0.0-alpha.41`** (2026-12-24): the repository installs isolated, compiles in place and keeps
  the research tools in `research/`; TypeScript 7.1, Biome and Vitest; page console messages on
  request (`pageConsole`).
- **Unreleased**: on `main`, not yet in a release.

Issue and pull request numbers (#n) refer to
[Stag-Org/hero](https://github.com/Stag-Org/hero/issues).

## Upgrade checklist

1. Point your package manager at GitHub Packages and rename every `@ulixee/*` import that Hero publishes to
   `@stag-org/*` ([details](#1-packages-are-stag-org-on-github-packages)).
2. Run Node 20 or newer ([details](#2-nodejs-20-or-newer)).
3. Give the install a GitHub token that can read Stag-Org's Chrome releases
   ([details](#3-chrome-158-is-the-default-and-comes-from-stag-orgs-own-packages)).
4. Add `{ world: 'main' }` to `getJsValue` and `executeJs` calls that read page globals, or set
   `defaultJsWorld: 'main'` ([details](#4-getjsvalue-and-executejs-run-in-the-isolated-world)).
5. Register Core plugins with `HeroCore.use()` where Core runs
   ([details](#6-core-loads-only-the-plugins-registered-on-it)).
6. Pass session tokens when you resume or replay a session from another connection
   ([details](#7-a-session-answers-only-the-connection-that-created-it)).
7. If you scrape sites with broken certificates, opt out per session
   ([details](#5-website-certificates-are-verified)).
8. If a client sets `allowExternalDriver`, `noChromeSandbox`, `useRemoteDebuggingPort` or `proxyPort`,
   move the setting to where Core runs, allow it there, or add your in-process connection as trusted
   ([details](#13-core-decides-how-chrome-launches)). If it opens `file:` URLs, allow them where Core
   runs ([details](#14-a-tab-opens-only-web-pages)).
9. If a new connection creates a session with a stored session's `sessionId`, pass that session's
   `sessionToken`. Resume or replay a stored session with the `sessionDbDirectory` it is stored in
   ([details](#15-reusing-a-stored-sessions-id-needs-its-token)). Set Core's limit on concurrent
   sessions where Core runs ([details](#16-a-clients-maxconcurrency-no-longer-lowers-cores-limit)).
10. Read [smaller behaviour changes](#17-smaller-behaviour-changes) for anything your scripts measure
    (screen size, screenshots, timers in background tabs, error names).

---

## Breaking changes

### 1. Packages are `@stag-org`, on GitHub Packages

_Since 2.0.0-alpha.35._

The 17 published packages moved from `@ulixee/*` to `@stag-org/*` and are published to GitHub
Packages (`https://npm.pkg.github.com`), not npmjs.com. They are internal to the Stag-Org
organization, so installing them needs a GitHub token with `read:packages` from an account in the
organization.

| Ulixee                                | Stag-Org                                |
| ------------------------------------- | --------------------------------------- |
| `@ulixee/hero`                        | `@stag-org/hero`                        |
| `@ulixee/hero-core`                   | `@stag-org/hero-core`                   |
| `@ulixee/hero-playground`             | `@stag-org/hero-playground`             |
| `@ulixee/hero-interfaces`             | `@stag-org/hero-interfaces`             |
| `@ulixee/hero-plugin-utils`           | `@stag-org/hero-plugin-utils`           |
| `@ulixee/hero-timetravel`             | `@stag-org/hero-timetravel`             |
| `@ulixee/execute-js-plugin`           | `@stag-org/execute-js-plugin`           |
| `@ulixee/default-browser-emulator`    | `@stag-org/default-browser-emulator`    |
| `@ulixee/default-human-emulator`      | `@stag-org/default-human-emulator`      |
| `@ulixee/real-user-agents`            | `@stag-org/real-user-agents`            |
| `@ulixee/unblocked-agent`             | `@stag-org/unblocked-agent`             |
| `@ulixee/unblocked-agent-mitm`        | `@stag-org/unblocked-agent-mitm`        |
| `@ulixee/unblocked-agent-mitm-socket` | `@stag-org/unblocked-agent-mitm-socket` |
| `@ulixee/unblocked-specification`     | `@stag-org/unblocked-specification`     |
| `@ulixee/js-path`                     | `@stag-org/js-path`                     |
| `@ulixee/commons`                     | `@stag-org/commons`                     |
| `@ulixee/net`                         | `@stag-org/net`                         |
| `@ulixee/awaited-dom`                 | `@stag-org/awaited-dom`                 |

`@ulixee/awaited-dom` (the AwaitedDOM types and classes that `hero.document` and query results use)
is `@stag-org/awaited-dom` since 2.0.0-alpha.38 (#130): change imports such as
`@ulixee/awaited-dom/base/interfaces/super` to `@stag-org/awaited-dom/base/interfaces/super`. Hero
no longer installs any `@ulixee/*` package. `@ulixee/cloud` is a separate Ulixee project that this
fork does not publish or support: since 2.0.0-alpha.38 the client no longer looks for it or
recommends it, and errors point to `CoreServer` instead. See
[docs/futures/cloud.md](docs/futures/cloud.md).

Before:

```js
// npm i @ulixee/hero-playground
import Hero from '@ulixee/hero-playground';
import ExecuteJsPlugin from '@ulixee/execute-js-plugin';
```

After:

```ini
# .npmrc in your project (or ~/.npmrc)
@stag-org:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

```js
// pnpm add @stag-org/hero-playground
import Hero from '@stag-org/hero-playground';
import ExecuteJsPlugin from '@stag-org/execute-js-plugin';
```

The version numbers continue from Ulixee's (`2.0.0-alpha.35` is the fork's first release of its
own). Do not mix `@ulixee/*` and `@stag-org/*` Hero packages in one project: a Ulixee client and a
Stag-Org Core are not tested together.

**Old behaviour:** there is no way to keep the `@ulixee` names with this fork's code. To stay on
Ulixee's Hero, keep installing `@ulixee/*@2.0.0-alpha.34` from npmjs.com.

### 2. Node.js 20 or newer

_Since 2.0.0-alpha.35._

`engines.node` is now `>=20` (was `>=18`), because `better-sqlite3` moved from 11 to 12, which
supports Node 20 and later and has Node 26 builds. CI tests Node 26 only (Ulixee tested 20 and 22).

Before: Node 18, 20 or 22. After: Node 20 or newer, tested on 26.

Node 24 and later no longer send HTTP/2 stream priority. Since #47 (2.0.0-alpha.37) Hero no longer
asks Node for it, so Node prints no `DEP0194`, and the MITM socket writes Chrome's priority into
each request's HEADERS frame itself.

**Old behaviour:** Node 18 is not supported. Stay on Ulixee's Hero if you must run Node 18.

### 3. Chrome 158 is the default, and comes from Stag-Org's own packages

_Chrome packages since 2.0.0-alpha.35 (default Chrome 143); Chrome 158 default since
2.0.0-alpha.36._

- **Default Chrome:** 139 (`@ulixee/chrome-139-0`) in Ulixee Hero; 158 (`@stag-org/chrome-158-0`,
  158.0.8127.108; Linux 158.0.8127.107) in this fork.
- **Older Chrome:** `@ulixee/chrome-N-0` from npmjs.com in Ulixee Hero; `@stag-org/chrome-135-0` and
  `@stag-org/chrome-130-0` in this fork (see
  [Older Chromes are `@stag-org` packages too](#older-chromes-are-stag-org-packages-too)).
- **Chrome launcher:** `@ulixee/chrome-app` in Ulixee Hero; `@stag-org/chrome-app` in this fork.
- **Chrome download** uses the GitHub Container Registry by default, with archived releases as a fallback.
- **Emulation data:** up to Chrome 143 in Ulixee Hero; adds Chrome 158 profiles (macOS 13, 14, 15,
  26, 27; Windows 10, 11; Linux runtime polyfills) in this fork.

The Chrome installer tries `ghcr.io/stag-org/chrome-builds` first. Registry access requires read access to the package (`read:packages` for a classic token). The fallback uses archived release assets in `Stag-Org/chrome-versions-private` and requires read access to that repository's contents. New builds may exist only in the registry.

The installer checks `CHROME_VERSIONS_TOKEN`, `GITHUB_PACKAGES_TOKEN`, `GITHUB_TOKEN`, `GH_TOKEN`, `NODE_AUTH_TOKEN`, then the GitHub Packages entry in `.npmrc`. Set `CHROME_BUILDS_SOURCE` to `registry` or `releases` to select a single source. Override those locations with `CHROME_BUILDS_IMAGE` or `CHROME_VERSIONS_REPO`. An explicit `CHROME_VERSIONS_DOWNLOAD_URL` selects a mirror.

The 158 emulation data starts at macOS 13: BrowserStack has no Chrome 158 on macOS 12, so a user
agent for macOS 12 maps to macOS 13 data. Chrome 130 and 135 are still tested, weekly instead of on
every pull request. Chrome 120 is no longer tested.

#### Older Chromes are `@stag-org` packages too

_Since 2.0.0-alpha.38 (#131)._ Chrome 135 and 130 are now Stag-Org packages, so the fork installs no
`@ulixee/chrome-*` package anywhere (Ulixee's packages are no longer maintained):

| Package                  | Used for                                               |
| ------------------------ | ------------------------------------------------------ |
| `@stag-org/chrome-159-0` | Built, not used yet (no emulation data for 159)        |
| `@stag-org/chrome-158-0` | The default Chrome                                     |
| `@stag-org/chrome-135-0` | Weekly older-Chrome tests (135.0.7049.115; Linux .114) |
| `@stag-org/chrome-130-0` | Weekly older-Chrome tests (130.0.6723.117; Linux .116) |

Chrome 135 and 130 are Ulixee's own builds, copied into Stag-Org/chrome-versions releases (Google no
longer serves installers that old), so they need the same token as Chrome 158. The weekly Test
Matrix installs them from there. They have limits that newer Chrome doesn't:

- Unpacked `extensions` need Chrome 146 or newer; Hero refuses them on older Chrome.
- In `emulation: 'native'`, headless Chrome before 139 reports empty `formFactors`, and Linux Chrome
  before 137 reports the kernel version as `platformVersion`.
- In headless mode, Chrome before 142 leaves the window's position out of mouse events' `screenX`
  and `screenY`.

To use one, install it and name it as the default (or pick it with a `userAgent` selector such as
`~ chrome = 135`):

```sh
pnpm add @stag-org/chrome-135-0 --allow-build=@stag-org/chrome-135-0   # GitHub Packages, with the token above
export ULX_DEFAULT_BROWSER_ID=chrome-135-0
```

_Since 2.0.0-alpha.38._ Hero looks up `@stag-org/chrome-N-0` only, as Ulixee Hero looked up only
`@ulixee/chrome-N-0`. A Ulixee Chrome package you installed yourself (`@ulixee/chrome-143-0`, for
example) is no longer used: install the `@stag-org` package of that version instead.

For a published older version, install the package and set the corresponding browser ID.

```sh
npm i @stag-org/chrome-135-0
export ULX_DEFAULT_BROWSER_ID=chrome-135-0
```

In this fork, a Chrome version Stag-Org doesn't publish yet (Ulixee built 131 to 134 and 136 to 144)
becomes a `@stag-org` package when Stag-Org/chrome-versions' "Mirror Ulixee Releases" workflow
copies it.

### 4. `getJsValue` and `executeJs` run in the isolated world

_Since 2.0.0-alpha.37 (#42, PR 88)._

`getJsValue` (on `Hero`, `Tab` and `FrameEnvironment`) and the execute-js plugin's `executeJs` now
run in Hero's isolated world unless the call asks for the page's main world. The isolated world
shares the DOM with the page, so the website can't see your code run or change what built-ins such
as `JSON.stringify` and `fetch` return. It does not share the page's JavaScript globals.

What breaks, silently in some cases:

- A global the page defined reads as `undefined`, with no error.
  `getJsValue('window.__NEXT_DATA__')` used to return the page's data and now returns `undefined`.
  Hero logs a hint for an isolated read of `window.<name>` that returns `undefined`.
- A bare global name or a page function throws a `ReferenceError`. Its message says to pass
  `{ world: 'main' }`.
- Values Hero's browser emulator changes in page JavaScript exist only in the main world. In the
  isolated world they read as the real browser's values. For example
  `navigator.hardwareConcurrency`, `navigator.deviceMemory`, WebGL vendor and renderer, and
  `performance.memory` read as the host's. Values Chrome itself emulates are the same in both
  worlds: `navigator.userAgent`, `navigator.userAgentData`, screen size, locale and timezone.

Before:

```js
const nextData = await hero.getJsValue('window.__NEXT_DATA__');
const cores = await hero.getJsValue('navigator.hardwareConcurrency'); // the emulated value

hero.use(ExecuteJsPlugin);
const state = await hero.executeJs(() => window.__APP_STATE__);
```

After, choosing the world per call:

```js
const nextData = await hero.getJsValue('window.__NEXT_DATA__', { world: 'main' });
const cores = await hero.getJsValue('navigator.hardwareConcurrency', { world: 'main' });

hero.use(ExecuteJsPlugin);
const state = await hero.executeJs({ world: 'main' }, () => window.__APP_STATE__);

// DOM reads need no change and stay invisible to the page
const title = await hero.getJsValue('document.title');
```

**Old behaviour, for a whole session:**

```js
const hero = new Hero({ defaultJsWorld: 'main' });
```

The website can observe code that runs in the main world, as it could with Ulixee's Hero. See
[JavaScript Worlds](docs/advanced-client/frame-environment.md#js-worlds).

### 5. Website certificates are verified

_Since 2.0.0-alpha.36 (PR 64)._

Hero's proxy now verifies each website's certificate as Chrome does, against the root certificates
of the machine running Core. Ulixee's Hero accepted every certificate unless
`ULX_MITM_ALLOW_INSECURE=false` was set.

A certificate that is untrusted, expired or issued for another host now fails the request:

- `goto` rejects with a `CertificateError` whose message starts with the Chrome error code
  (`net::ERR_CERT_AUTHORITY_INVALID`, `net::ERR_CERT_DATE_INVALID`,
  `net::ERR_CERT_COMMON_NAME_INVALID` or `net::ERR_CERT_INVALID`) and names the host.
- Scripts, images, `fetch` calls and other subresources with such a certificate fail to load in the
  page, as in Chrome. Before, the page received an HTTP 504 for them.

Before: a site with a self-signed or expired certificate loaded. After: it fails as above.

**Old behaviour**, for one session:

```js
const hero = new Hero({ allowInsecureCertificates: true });
```

or for every session in a Core, with the environment variable `ULX_MITM_ALLOW_INSECURE=true`. A
session's own setting wins over the variable, and each session that accepts invalid certificates
logs a warning. To trust an extra certificate authority instead (a corporate proxy, for example),
add it to the system root store of the machine running Core, or on Linux point `SSL_CERT_FILE` or
`SSL_CERT_DIR` at it. See
[Website Certificates](docs/overview/configuration.md#website-certificates).

### 6. Core loads only the plugins registered on it

_Since 2.0.0-alpha.36 (PR 67)._

`HeroCore.allowDynamicPluginLoading` now defaults to `false`. Core no longer loads a plugin because
a client named its module or path. A client plugin whose Core plugin is not registered makes session
creation fail with an error that names the missing plugin.

This affects every plugin with a Core part, including `@stag-org/execute-js-plugin`, even when the
script and Core run in one process.

Before:

```js
import Hero from '@ulixee/hero-playground';
import ExecuteJsPlugin from '@ulixee/execute-js-plugin';

const hero = new Hero();
hero.use(ExecuteJsPlugin); // Core loaded the plugin's Core half by itself
```

After:

```js
import HeroCore from '@stag-org/hero-core';
import Hero from '@stag-org/hero-playground';
import ExecuteJsPlugin from '@stag-org/execute-js-plugin';

HeroCore.use(ExecuteJsPlugin); // where Core runs, before sessions start

const hero = new Hero();
hero.use(ExecuteJsPlugin);
```

**Old behaviour**, where every client is trusted to run code on the Core machine:

```js
import HeroCore from '@stag-org/hero-core';

HeroCore.allowDynamicPluginLoading = true;
```

See [Core Plugins](docs/plugins/core-plugins.md#dynamic-plugin-loading).

### 7. A session answers only the connection that created it

_Since 2.0.0-alpha.36 (PR 67)._

Each session now has a token, returned only to the connection that created it
(`await hero.sessionToken`). Another connection, such as the next run of your script, must present
it to send commands to the session, resume it or read its data. A script that creates and uses a
session on one connection needs no change.

Before:

```js
// run 1
const hero = new Hero({ sessionKeepAlive: true });
Fs.writeFileSync('session.txt', await hero.sessionId);

// run 2
const hero = new Hero({ resumeSessionId: Fs.readFileSync('session.txt', 'utf8') });
```

After:

```js
// run 1
const hero = new Hero({ sessionKeepAlive: true });
const session = { sessionId: await hero.sessionId, sessionToken: await hero.sessionToken };
Fs.writeFileSync('session.json', JSON.stringify(session), { mode: 0o600 });

// run 2
const { sessionId, sessionToken } = JSON.parse(Fs.readFileSync('session.json', 'utf8'));
const hero = new Hero({ resumeSessionId: sessionId, resumeSessionToken: sessionToken });
```

`HeroReplay` and other reads of another session's data (snippets, detached elements, resources) take
`replaySessionId` with `replaySessionToken` in the same way.

**Old behaviour**, where every client is trusted with every session:

```js
HeroCore.allowSessionAccessFromAnyConnection = true;
```

### 8. Session ids and session database folders are checked

_Since 2.0.0-alpha.36 (PR 67)._

- A `sessionId` you choose must be 6 to 64 characters of `a-z`, `A-Z`, `0-9`, `-` and `_`. Other ids
  are refused. There is no switch for this one: rename ids that don't fit.
- A `sessionDbDirectory` is resolved inside Core's data directory, and Core creates it if it is
  missing. A directory outside the data directory is refused.

Before:

```js
new Hero({ sessionId: 'job 1/a' });
new Hero({ sessionDbDirectory: '/var/hero-sessions' }); // outside Core's dataDir
```

After:

```js
new Hero({ sessionId: 'job-1-a' });
new Hero({ sessionDbDirectory: 'sessions' }); // resolved inside Core's dataDir
```

**Old behaviour** for the directory, where Core runs:

```js
HeroCore.allowSessionDbDirectoryOutsideDataDir = true;
```

### 9. Resuming a session needs its proxy URL again

_Since 2.0.0-alpha.36 (PR 67)._

The password in an `upstreamProxyUrl` is now replaced with `redacted` in the stored session record,
in `hero.meta` and in logs. A session resumed from its stored record therefore has no proxy
password.

Before: `new Hero({ resumeSessionId })` reused the stored proxy URL. After: pass it again.

```js
const hero = new Hero({ resumeSessionId, resumeSessionToken, upstreamProxyUrl });
```

There is no switch to store the password again.

### 10. Fewer Chrome launch flags

_Since 2.0.0-alpha.37 (#39, PR 86)._

The default browser emulator no longer passes 14 Chrome flags whose effect a page can measure. The
visible differences:

- **Timers in hidden or background tabs are throttled**, as in a normal Chrome
  (`--disable-background-timer-throttling`, `--disable-backgrounding-occluded-windows` and
  `--disable-renderer-backgrounding` are gone). Scripts that drive several tabs at once and rely on
  timers in the tabs not in front can run slower.
- **Windows profiles show scrollbars that take space.** `--hide-scrollbars` is gone. Scrollbars are
  now hidden per page for macOS profiles only, as on a real Mac. On a Windows profile,
  `window.innerWidth` minus `document.documentElement.clientWidth` is now the scrollbar's width, and
  screenshots show scrollbars.
- An `http:` script on an `https:` page is blocked as mixed content
  (`--allow-running-insecure-content` is gone).
- Chrome's component extensions and default apps are present (`--disable-extensions`,
  `--disable-default-apps`).
- Colours follow the display's colour profile instead of being pinned to sRGB
  (`--force-color-profile=srgb`).
- Lazy iframes load lazily, history.pushState is rate limited, and paint holding is on
  (`LazyFrameLoading`, `--disable-ipc-flooding-protection`, `PaintHolding`).

The full list is `removedPageMeasurableFlags` in
`@stag-org/default-browser-emulator/lib/helpers/configureBrowserLaunchArgs`.

**Old behaviour:** add the flags you need back with a Core plugin.

```js
import HeroCore from '@stag-org/hero-core';
import { CorePlugin } from '@stag-org/hero-plugin-utils';

class KeepTimersRunning extends CorePlugin {
  static id = 'keep-timers-running';
  onNewBrowser(browser) {
    browser.engine.launchArguments.push(
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--hide-scrollbars',
    );
  }
}

HeroCore.use(KeepTimersRunning);
```

### 11. Each session has the screen, window and pixel ratio of a real device

_Since 2.0.0-alpha.37 (#23, PR 75)._

Ulixee's Hero gave every session a 1440 × 900 screen with a device pixel ratio of 1, and a window
that filled the screen less a fixed frame. Each session now takes its screen, pixel ratio and colour
depth from a real product of its emulated device (for example a MacBook Air 13-inch), its available
area from the operating system's taskbar or menu bar, and a window placed inside that area. Chrome's
window is resized to match, headless too.

What you may notice:

- `screen.width`, `screen.height`, `innerWidth`, `innerHeight` and `devicePixelRatio` vary between
  sessions.
- **Screenshots are larger** on devices with a pixel ratio above 1 (1.25 to 2 on most devices in the
  catalog), because Chrome captures device pixels.
- Layouts with breakpoints can change between sessions.

**Old behaviour:** set the viewport yourself. A viewport you pass is kept as is.

```js
const hero = new Hero({
  viewport: {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    screenWidth: 1440,
    screenHeight: 900,
    positionX: 0,
    positionY: 0,
  },
});
```

A user profile saved with Ulixee's default viewport gets a device screen once, and Core logs
`DeviceProfile.replacedLegacyViewport`.

### 12. Hero's downloaded Chrome is re-signed on macOS

_Since 2.0.0-alpha.35._

On macOS, before it first launches a Chrome from its own download folder
(`~/Library/Caches/ulixee/chrome`, or `BROWSERS_DIR`), Hero changes the app's bundle ID from
`com.google.Chrome` to `org.ulixee.chrome` and re-signs it ad hoc. Otherwise Google's updater
mistakes it for the Mac's own Chrome and replaces it with the current release partway through a run.
A Chrome whose major version no longer matches the package now fails to launch with
`ChromeVersionMismatchError` and a message on how to reinstall, instead of launching the wrong
version.

Before: Hero's copy kept Google's bundle ID and could be updated in place. After: it has its own ID
and stays at its version.

**Old behaviour:** none. To run a Chrome Hero did not download, point `CHROME_<major>_BIN` (for
example `CHROME_158_BIN`) at its executable; Hero only changes the copies in its own download
folder.

### 13. Core decides how Chrome launches

_Since 2.0.0-alpha.39._

Core no longer takes the session options that choose what it launches, or how, from a client:
`browserEngine` (or an `executablePath` or `launchArguments` beside it), `proxyPort`,
`noChromeSandbox`, `useRemoteDebuggingPort` and `allowExternalDriver`. A session that sets one of
them to anything but `false` is refused with an error that names the option. This applies to every
connection over the network, including the local Core that `hero-core start` runs, and to a
connection in your script's own process unless the script adds it as trusted (below).

A resumed session keeps the launch options it was created with, and a `sessionDbDirectory` given
when it resumes is resolved inside Core's data directory, as it is when a session is created.

Only the emulation settings of a session's options (`viewport`, `timezoneId`, `locale`,
`geolocation`, `localeFromIp`, `geolocationFromIp`, the `upstreamProxy*` settings,
`dnsOverTlsProvider` and `allowInsecureCertificates`) are copied onto the emulation profile that
plugins read. The other options stay in `profile.options`.

Before:

```js
const hero = new Hero({ noChromeSandbox: true });
```

After, where Core runs. With `hero-core start` or the Docker service, set it in the environment
they start in:

```bash
ULX_NO_CHROME_SANDBOX=true pnpm exec hero-core start
```

A script that runs Core in its own process and adds its connection with `{ trusted: true }` keeps
passing launch options. `@stag-org/hero-playground` and the MCP server's own Core (`hero-mcp`
without `--core`) do this, so they need no change:

```js
import HeroCore from '@stag-org/hero-core';
import Hero, { ConnectionToHeroCore } from '@stag-org/hero';
import { TransportBridge } from '@stag-org/net';

const core = new HeroCore();
const bridge = new TransportBridge();
core.addConnection(bridge.transportToClient, { trusted: true });
const hero = new Hero({
  connectionToCore: new ConnectionToHeroCore(bridge.transportToCore),
  noChromeSandbox: true,
});
```

See [A connection in your own process](docs/advanced-concepts/multiple-clients.md#a-connection-in-your-own-process).

**Old behaviour**, where every client is trusted to run programs on the Core machine (needed for
`allowExternalDriver` from a client that isn't trusted, as it has no setting of its own where Core
runs):

```js
import HeroCore from '@stag-org/hero-core';

HeroCore.allowClientLaunchOptions = true;
```

With `hero-core start` or the Docker service, which run no code of yours, set the environment
variable where Core starts instead. A value set in code wins over it.

```bash
ULX_ALLOW_CLIENT_LAUNCH_OPTIONS=true pnpm exec hero-core start
```

### 14. A tab opens only web pages

_Since 2.0.0-alpha.39._

`goto` takes `http:`, `https:`, `data:` and `about:blank` URLs. Other schemes, such as `file:`,
`chrome:` and `view-source:`, are refused, and so are the storage origins of a restored `userProfile`
that use them. This applies to trusted connections in your script's own process too, since a script
can open links it read from web pages.

Before:

```js
await hero.goto('file:///home/me/page.html');
```

After: serve the file over HTTP, for example from a local server, or pass its HTML as a `data:` URL.

**Old behaviour**, where every client is trusted to read the files of the Core machine:

```js
import HeroCore from '@stag-org/hero-core';

HeroCore.allowAnyNavigationScheme = true;
```

or, where Core starts (for `hero-core start` and the Docker service):

```bash
ULX_ALLOW_ANY_NAVIGATION_SCHEME=true pnpm exec hero-core start
```

### 15. Reusing a stored session's id needs its token

_Since 2.0.0-alpha.39._

A `sessionId` you choose can name a session whose database is already stored. Creating a session
with it opens that database again, so Core now treats it like a resume: the connection that created
the stored session can use the id again, and any other connection must pass that session's token as
the new `sessionToken` option. An id with no stored database works as before.

Core also tells stored sessions apart by their database, not by their id alone. Resume and replay
read the stored session in the new session's `sessionDbDirectory` (Core's default directory if you
give none), and check its token there. Core used to find an open session's database by its id,
whatever directory the later session named.

Before:

```js
// the next run, on a new connection, uses the id of yesterday's stored session again
const hero = new Hero({ sessionId: 'nightly-report' });

// another connection reads a session stored in 'reports' while it is open
const replay = new Hero({ replaySessionId, replaySessionToken });
```

After:

```js
// with the stored session's token (await hero.sessionToken in the run that created it)
const hero = new Hero({ sessionId: 'nightly-report', sessionToken });
// or give each run a new id
const hero = new Hero({ sessionId: `nightly-report-${date}` });

// with the directory the session is stored in
const replay = new Hero({ replaySessionId, replaySessionToken, sessionDbDirectory: 'reports' });
```

A script that runs Core in its own process and adds its connection with `{ trusted: true }` can
create a session with a stored session's `sessionId` without its token. `@stag-org/hero-playground`
does this. Resuming or replaying another connection's session still needs its token. See
[A connection in your own process](docs/advanced-concepts/multiple-clients.md#a-connection-in-your-own-process).

**Old behaviour**, where every client is trusted with every session. It turns off the token checks;
resume and replay still read the `sessionDbDirectory` you give:

```js
import HeroCore from '@stag-org/hero-core';

HeroCore.allowSessionAccessFromAnyConnection = true;
```

or, where Core starts (for example with `hero-core start`), `ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION=true`.

### 16. A client's `maxConcurrency` no longer lowers Core's limit

_Since 2.0.0-alpha.39._

Core's limit on concurrent sessions applies to all its connections. A client's `maxConcurrency`,
which it sends when it connects, used to lower that limit for every connection until Core restarted.
Core now keeps the limit it starts with (`maxConcurrentClientCount`, default 10), and a client's
`maxConcurrency` limits only that client's own sessions.

Before:

```js
// also lowered Core's limit to 2, for every client
const hero = new Hero({ connectionToCore: { host, authToken, maxConcurrency: 2 } });
```

After, where Core runs:

```js
import HeroCore from '@stag-org/hero-core';

await HeroCore.start({ maxConcurrentClientCount: 2 });
```

A client keeps its `maxConcurrency` to limit its own sessions. `hero-core start` and the Docker
service start Core with the default limit.

**Old behaviour:** none. Set Core's limit where Core runs.

### 17. Smaller behaviour changes

- **Windows hosts aren't supported.** _Since 2.0.0-alpha.38 (decided 2026-12-19)._ Hero is tested on
  Linux (every pull request) and macOS (on demand) only. The Windows code is still there, but
  nothing checks it on each change. Emulating Windows devices is unchanged. See
  [docs/decisions/windows-hosts.md](docs/decisions/windows-hosts.md).
- **Proxy failures have their own error.** _Since 2.0.0-alpha.36 (#63)._ A dead or refusing upstream
  proxy used to reach `goto` as Chrome's `net::ERR_HTTP_RESPONSE_CODE_FAILURE`, the same as a
  website's empty 504. It now rejects with an error whose `code` is `ERR_UPSTREAM_PROXY_CONNECT`,
  whose `name` is `HttpProxyConnectError` or `Socks5ProxyConnectError`, and whose `proxyStatusCode`
  holds the proxy's answer when it gave one. The message still ends with Chrome's error text in
  parentheses, so code that matches the message keeps working; code that checks `error.name` needs
  the new names.
- **The MITM socket binary comes from Stag-Org's releases.** _Since 2.0.0-alpha.35._
  `@stag-org/unblocked-agent-mitm-socket` downloads `connect` from Stag-Org/hero releases, not
  ulixee/hero. Set `ULX_MITM_SOCKET_RELEASES_URL` to use a mirror. When no release is reachable, it
  builds with Go if Go is installed (Go 1.27 or newer).
- **The MITM socket binary is checked against checksums in the package.** _Since 2.0.0-alpha.39._ The
  published package carries its release's `connect.checksum`, and a downloaded `connect` that
  doesn't match it is not installed, so a mirror must serve the release's own files. A copy without
  `connect.checksum` (built from this repository) builds `connect` with Go, or downloads it only when
  `ULX_MITM_SOCKET_RELEASES_URL` names the release, whose `connect.checksum` it then uses. Downloads
  through `HTTPS_PROXY` verify the server's certificate: behind a proxy that re-signs TLS, add its
  CA with `NODE_EXTRA_CA_CERTS`. A `NO_PROXY` entry exempts only the hosts it names (`.example.com`
  or `*.example.com` for subdomains, an optional `:port`, `*` for all).
- **IP lookups through a proxy use https.** _Since 2.0.0-alpha.39._ Through an `http:` or `https:` upstream
  proxy, `upstreamProxyIpMask.ipLookupService` is requested over `https:`, even when its URL starts
  with `http:`. This host's own IP is looked up again after 5 minutes, instead of once per process.
- **Locale.** _Since 2.0.0-alpha.36 (PR 24)._ Only the first entry of `locale` is used for
  formatting (`Intl`, dates, numbers). With the default `en-US,en`, `Intl` now resolves to `en-US`
  (it was `en`). The whole list still sets `navigator.languages` and `Accept-Language`.
- **GPU.** _Since 2.0.0-alpha.36 (#22)._ Sessions no longer all report `Intel Inc.` /
  `Intel Iris OpenGL Engine`. Each reports the GPU of a real device that fits its operating system,
  with that device's WebGL limits, extensions and shader precision. To pin the old values, pass
  `webGlParameters` (`{ 37445: 'Intel Inc.', 37446: 'Intel Iris OpenGL Engine' }`) in the user
  profile's `deviceProfile` ([User Profile](docs/advanced-client/user-profile.md#deviceprofile)); no
  device is chosen then.
- **Hardware values.** _Since 2.0.0-alpha.37 (#23)._ `hardwareConcurrency`, `deviceMemory` and the
  JavaScript heap limit come from the same product as the screen, so they vary per session.
  `deviceMemory` is at most 8 through Chrome 146 and 2 to 32 from Chrome 147, as in Chrome. Values
  you set are kept.
- **Client hint headers.** `Sec-CH-UA-Full-Version-List` and `userAgentData` report the session's
  full version for every brand; "Google Chrome" said `x.0.0.0` before (_since 2.0.0-alpha.36, #20_).
  `Device-Memory`, `Sec-CH-Device-Memory`, `DPR` and viewport hint headers carry the session's
  values and are no longer added to requests where Chrome would not send them (_since
  2.0.0-alpha.37, #23_).
- **Request header order.** _Since 2.0.0-alpha.37 (#70)._ Headers follow the recorded Chrome order
  that best matches each request, instead of a recorded order picked at random.
- **Worker emulation.** _Since 2.0.0-alpha.37 (#44)._ Workers are no longer held at a breakpoint
  while Hero injects its overrides. A worker that was already running when Hero attached, or whose
  emulation failed, logs a warning with its URL.
- **Network RTT.** _Since 2.0.0-alpha.37 (#46)._ A session's `deviceProfile.rtt` is 50 or 100 ms (25
  is gone) and a value you set is rounded to 50 ms steps: Chrome now reports it natively (Chrome 142
  and later), and Chrome only reports RTT in 50 ms steps. `navigator.connection.downlink` reports
  Chrome's 10 Mbps cap instead of the host's measurement.
- **Injected script names.** _Since 2.0.0-alpha.37 (#43)._ The browser emulator's injected script is
  named like a bundle file (`chunk-<8 hex>.js`), per session, instead of `<anonymous-0.x>`. Code
  that filtered stack traces on the old name needs the new pattern.
- **Web Bluetooth and Web Share on Linux.** _Since 2.0.0-alpha.38 (#98)._ On a Linux host, Chrome
  starts with `--enable-blink-features=WebBluetooth,WebShare`, which Windows and macOS Chrome have
  on by default. `navigator.bluetooth`, `navigator.share` and `navigator.canShare` are Chrome's own
  instead of emulator polyfills, so calls reach Chrome: a Linux server has no Bluetooth adapter or
  share service, so `requestDevice()` and `share()` fail as on a desktop without them. macOS
  sessions keep reporting `getAvailability()` as `true`.
- **Stricter types in `@stag-org/commons`, `@stag-org/net`, the MITM proxy, the agent, the client,
  Core and Time Travel.** _Since 2.0.0-alpha.38 (#59)._ `commons`, `specification`, `net`,
  `js-path`, `agent/mitm-socket`, `agent/mitm`, `agent/main`, `interfaces`, `client`,
  `plugin-utils`, `core`, `timetravel`, the MCP server (`mcp`), the default human emulator, the
  default browser emulator, `real-user-agents`, `execute-js` and the ad blocker now compile with
  `strict: true`, so some types say what the code already returned. This only matters to code
  compiled with `strictNullChecks`:

  - These can return `null`: `toUrl`, `getProxyForUrl`, `SourceLoader.getSource` and
    `getFileContents`, `UlixeeConfig.findConfigDirectory`, `UlixeeHostsConfig.getVersionHost` and
    `checkLocalVersionHost`, `TimedCache.value` and `Timer.timeout`.
  - These can return `undefined`: `LruCache.get`, `first` and `last` (`asyncUtils`).
  - `IResolvablePromise`'s `promise`, `resolve` and `reject` are no longer optional.
  - `sessionId` in log data accepts `null`.
  - In `net`: `ConnectionToCore.sendRequest` can resolve `undefined` (a request cancelled by a
    disconnect), `connectAction`, `disconnectAction`, `DisconnectedError.host`,
    `WsTransportToCore.host` and `IConnectionToClient.disconnectPromise` can be unset.
  - `IHttpSocketWrapper` (and `MitmSocket`): `socket`, `dnsResolvedIp`, `remoteAddress`,
    `localAddress`, `serverName` and the `dnsLookupTime`, `connectTime`, `errorTime` and `closeTime`
    timestamps are optional, since each is set only once that step happens.
  - `CertificateGenerator.getCertificate` (and `ICertificateGenerator`) returns `null` `cert` and
    `key` when the generator closes first.
  - Network hooks: `handleInterceptedRequest` can get an `undefined` resource type (a request
    blocked before its type was known), and `IHttp2ConnectSettings.settings` and `localWindowSize`
    are optional (a request Hero sends itself has no browser connection).
  - In `agent/mitm`: `IMitmRequestContext.clientToProxyRequest` and `cacheHandler` can be `null`;
    handlers take the new `IMitmRequestStart`; `Dns.lookupIp` and `RequestSession.lookupDns` can
    resolve `null` (every cached record expired); `MitmProxy.port` can be `undefined` before it
    listens. `CorePlugin.browserEngine` (plugin-utils) is optional, as in `IEmulationProfile`.
  - The `parseEnv*` helpers in `commons/lib/envUtils` accept `undefined`.
  - `TypedEventEmitter` listeners get a required `event` argument (it was optional).
  - Agent specification, as the agent fills it: `IFrame.url` is optional, `activeLoader` can be
    `undefined`, and `waitForLoad`, `getFrameElementNodePointerId`, `getNodePointerId` and
    `evaluateOnNode` can resolve `undefined`; `IFrameNavigations.top`, `get()` and
    `findMostRecentHistory()` can be `undefined`; most `INavigation` fields that are set later
    (`loaderId`, `resourceId`, `browserRequestId`, `finalUrl`, `navigationReason`, `doctype`) are
    optional; `IPage.navigate` can resolve without a `loaderId` (a navigation inside the document);
    `IBrowserContext.id` is `undefined` for the default context; `IExecJsPathResult`'s `nodePointer`
    can be `null`; a resource's `protocol` is `null` until its response; the `navigation-response`
    event's `frameId` and `timestamp` are optional; `IMouseResult`'s node ids are optional;
    `reloadJsPath` can resolve `undefined`; `getResourceTypeForChromeValue` accepts and returns
    `undefined`; `onHttpAgentInitialized` gets `null` when the MITM is off; IndexedDB `data` and
    `keyPath` can be `null`.
  - In `agent/main`: `Page.goto` and `reload` can resolve `undefined` (no matching resource),
    `goBack` and `goForward` can resolve `undefined` (no URL yet), `Browser.connectToPage` can
    resolve `undefined`, and a browser whose version is unknown reports `'Unknown'` and `-1`.
  - `IVersion.minor` (user agent options) is optional, as for Windows 10. In the default browser
    emulator: `IBrowserData`'s `windowChrome`, `domPolyfill` and `userAgentHints` can be
    `undefined`, `BrowserEngineOptions.default` is `undefined` when no Chrome with emulator data is
    installed, `buildUserAgentData` and `findWithSelector` can return `null`, and
    `MmdbGeoIpResolver` takes a `null` city database path. In `@stag-org/real-user-agents`:
    `RealUserAgents.findById` can return `undefined` and `findClosestVersionMatch` `null`.
  - In the client (`@stag-org/hero`): `findResource` and `waitForResource` can resolve `null`, and
    so can `Tab.waitForElement`, the `$waitFor*` element extensions, `getSnippet`,
    `DetachedElements.get` and `DetachedResources.get`; `sessionName` and `coreHost` can be
    `undefined`, and so can `CookieStorage.getItem`; `Resource.buffer` and `text`, and the fields of
    `ResourceResponse` and `ResourceRequest`, are optional for a resource without a response (or
    request details). `CoreSession.hero` is removed (it was never set). In the specification:
    `IResourceResponse`'s `url`, `timestamp` and `statusCode` are optional and `remoteAddress` and
    `buffer` can be `null`, `IResourceRequest.postData` can be `null`, `IResourceSummary.statusCode`
    is optional, `isMousePositionXY` is a type guard, and `ISessionMeta` has a new `ITabSessionMeta`
    (both ids set). `@stag-org/awaited-dom`'s `createNodePointer` can resolve `undefined`, and
    `decompressBuffer` (commons) accepts a `null` or `undefined` buffer and encoding.
  - In Core (`@stag-org/hero-core`): `Session.getTab`, `Tab.getFrameEnvironment` and
    `RemoteEvents.getEventTarget` can return `undefined`, and `Session.createTab`, `newTab` and
    `getLastActiveTab` `null`; `Session.browserEngine`, `userProfile` and `viewport` can be
    `undefined`, and the new `Session.requireBrowserContext()` throws for a session without an open
    browser; `HeroCore.isClosing`, `ConnectionToHeroClient.disconnectPromise` and
    `CoreServer.address` can be `null`; `Commands.lastId`, `ICommandMarker.lastId`,
    `FrameEnvironment.parentId`, `domNodeId` and `createdAtCommandId` can be `undefined`;
    `Tab.goto`, `reload`, `goBack`, `goForward` and `waitForLoad` and `FrameEnvironment.waitForLoad`
    can resolve `undefined`, and `getChildFrameEnvironment` `null`; `ISessionSummary.id` can be
    `null` (plugins run without a session); `IFrameMeta.parentFrameId`,
    `IDetachedElement.frameNavigationId` and `nodePreview`, `IHttpResponse.remoteAddress` and
    `ICommandMeta.tabId` and `frameId` are optional; an `INodeData.attributes` value can be `null`
    (the attribute was removed); and `IChallengeDetectionInput.document` can be `null`. Time
    Travel's `MirrorPage.load` resolves the callback's value only when given one, and
    `getNodeOuterHtml` can return a `null` html and an `undefined` url.
  - In Time Travel (`@stag-org/hero-timetravel`): `CommandTimeline.startTime` and `endTime` can be
    `undefined` (no commands), `TimetravelPlayer.loadTab` can resolve `undefined`, the player's
    event payloads allow an `undefined` paint index, range and url, `IAssertionAndResult.result` can
    be `null`, and `IFrontendDomChangeEvent`'s `previousPreviousSiblingId`, `previousParentNodeId`
    and `previousAttributes` values can be `null`.

  Runtime changes: a log entry whose `error` field is `null` no longer throws; `WsTransportToCore`
  given an empty host fails with "No host given for the connection to Core" instead of a
  `TypeError`; `getCertificate` returns null `cert` and `key` instead of throwing a `TypeError` when
  the generator closes while making a certificate; a MITM socket whose connect process exits before
  `connect()` no longer throws a `TypeError`; the default human emulator rejects a `move` or
  `scroll` step without a `mousePosition` with a clear error instead of a `TypeError`. In the MITM
  proxy: work still running for a request that already ended stops with "Request is no longer
  active" instead of a `TypeError`, and cleanup sets the context's request objects to `undefined`
  (was `null`); a failed system DNS lookup with no DNS-over-TLS error before it throws its own error
  (it threw `undefined`); a request agent that has closed refuses new connections with a
  `CanceledPromiseError`; and a WebSocket upgrade answered after its request closed is logged and
  its sockets closed, instead of an unhandled rejection. In the agent: a Chrome executable that
  fails to spawn now fails the launch with the spawn error (its check never let it reject); a Chrome
  lifecycle event without a loader id is ignored instead of throwing a `TypeError`; `Interactor`
  rejects an unknown key code, `Agent` a missing shared MITM proxy, a shared worker that has no
  page, and `waitForFrame` an unknown frame id with a clear error instead of a `TypeError`; storage
  events without a security origin are skipped; a WebSocket frame that arrives before the clock
  offset is known is stamped with the current time instead of `undefined`; `reloadJsPath` resolves
  `undefined` instead of `null` for a missing node; and the rect of an `<option>` outside a
  `<select>` (for example in a `<datalist>`) is its own instead of a `TypeError`. In the default
  browser emulator: a profile without a user agent option or browser engine fails with a clear
  error, and so does `DefaultBrowserEmulator.default()` when no Chrome with emulator data is
  installed (both were `TypeError`s); a public IP lookup that finds no address fails (an `undefined`
  IP went on to the GeoIP lookup), and one through a socket that has no connection fails instead of
  hanging; when only the available screen size is known, `screen.availHeight` and `availWidth` fall
  back to the window framing instead of `NaN`; a user agent string without a browser version parses
  as version 1.0 instead of throwing; and the unused `lib/plugins/FirstPartyCookiesPlugin` (Safari
  cookie rules, never registered) is removed. `RealUserAgents.extractMetaFromUserAgentId` throws a
  clear error for a string that is not a user agent id. In the client: when Core disconnects while a
  session is being created, Hero's commands reject with "No connection to Hero Core established."
  (they failed with a `TypeError` on `null`); a FlowCommand that is still not complete after
  `maxRetries` now throws, as documented (it resolved `undefined`); `hero.on`, `once` and `off` for
  `'connected'` return a resolved promise instead of `undefined`; a detached resource without a
  response no longer throws while it is built; `$exists` resolves `false` instead of `undefined`;
  and a detached element without HTML, a file chooser in an unknown frame, an empty `hero` given to
  `HeroReplay` and a plugin command for a tab that is not open fail with a clear error. In Core's
  session database: `ResourcesTable.updateSeenAtCommandId` wrote its two values to each other's
  columns (nothing called it yet), a session record with an empty viewport or device profile no
  longer throws when read, and `FramesTable.mainFrameIds` returns an empty set for an unknown tab
  instead of `undefined`. In Core: `Commands.resume` no longer throws when commands were not paused;
  an event listener command for a frame that is gone fails with "Target for command not available"
  (or resolves, for `removeEventListener`) instead of a `TypeError`; a plugin's `shouldActivate`
  gets an empty session summary when Core was given none (it called an `undefined` function), and
  `sessionSummary` after cleanup is that empty summary instead of `null`; `waitForLocation` with no
  matching resource, `detachElement` for a missing element, `hero.request` for a session without a
  user agent or a response without a status, a DomState listener started outside a command and
  `HeroCore` without a data directory (no `dataDir` option and no `ULX_DATA_DIR`) fail with a clear
  error instead of a `TypeError`; DomState assertions for a frame that is gone count as failed
  instead of throwing; `FrameEnvironment.getUrl` resolves `about:blank` before the frame's first
  document (it resolved `undefined`); the page recorder skips a stylesheet whose rules can no longer
  be read (it threw); Time Travel's mirror page leaves the device scale factor as it is when the
  viewport has none (Chrome refused the command without it); and a detached element keeps its
  document url when the mirror page's frame has none. In Time Travel: a timeline watch without
  extenders no longer throws when a command finishes; a command recorded without an end time counts
  as instant (its runtime was `NaN`); replaying the removal of a namespaced attribute passes the
  namespace and name in the right order (they were swapped, so the attribute stayed); and
  `MirrorNetwork` used after `close()` fails with "This MirrorNetwork is closed." instead of a
  `TypeError`.

---

## New features

### HTTP requests without a tab: `hero.request`

_Since 2.0.0-alpha.37 (#56, PR 85)._

`hero.request(url, init)` fetches a URL from Core with the session's identity: the emulator's TLS
ClientHello, Chrome's HTTP/2 settings, headers in Chrome's order for a navigation or a `fetch()`,
the session's cookies (shared with the browser both ways), DNS, connection pool and upstream proxy.
No JavaScript runs. It works beside the browser and in a `mode: 'browserless'` session, where Chrome
never starts. In a local benchmark, 100 pages took 0.27 s and 160 MB instead of 6.2 s and 1.8 GB.

```js
await hero.goto('https://example.com/');
const response = await hero.request('https://example.com/page2', {
  referrer: 'https://example.com/',
});
console.log(response.status, response.text());
```

See [HTTP Requests](docs/advanced-concepts/http-requests.md). HTTP/3 is not supported; the reasons
are in [docs/decisions/http3.md](docs/decisions/http3.md).

### Challenge pages

_Since 2.0.0-alpha.37 (#52, PR 87)._

Hero recognises bot-check pages (Cloudflare's interstitial and its Turnstile widget first), waits
for them to clear, clicks a widget's checkbox once with the human emulator, and reports the outcome.
It solves no image, audio or puzzle CAPTCHA, and never retries.

```js
const resource = await hero.goto(url, { handleChallenges: true }); // off by default
const result = await hero.waitForChallenge({ timeoutMs: 30e3 }); // null when there is none
const all = await hero.activeTab.getChallenges();
```

`Core.challengeDetectors` and `Core.onChallenge` add detectors or hand challenges to your own code.
Challenges are stored in a `Challenges` table and summarised in the session summary. See
[Challenge Pages](docs/advanced-concepts/challenges.md).

### Proxy pool, exit checks and proxy error codes

_Since 2.0.0-alpha.36 (#63, PR 66)._

- `ProxyPool` (exported by `@stag-org/hero`) leases one proxy per session and takes it back at
  close. It picks by round robin, weighted random, least recently used or your function; honours
  tags, sticky keys and a per-proxy session cap; builds gateway URLs per session (`{session}` in the
  URL); and rests failing proxies with a doubling, capped, jittered cooldown. Any object with an
  `acquire` method can replace it.
- `upstreamProxyExitCheck: { countryCode, rejectHostingNetwork }` fails a session with
  `ERR_UPSTREAM_PROXY_EXIT` before its first page when the proxy exits in the wrong country or on a
  hosting network (needs `ULX_GEOIP_DB`, and `ULX_GEOIP_ASN_DB` for networks).
- `hero.upstreamProxyLease` lets you report a block (`report('blocked')`). Proxy failures are
  reported for you.

```js
import Hero, { ProxyPool } from '@stag-org/hero';

const pool = new ProxyPool({
  proxies: [{ url: 'http://user:pass@proxy-1.example.com:8000', tags: { country: 'US' } }],
  verifyExit: true,
});
const hero = new Hero({ upstreamProxyUrl: pool });
```

See [Proxies in Hero](docs/PROXY.md).

### Timezone, languages and geolocation from the IP address

- **Timezone** _(since 2.0.0-alpha.36, #21)_: set `ULX_GEOIP_DB` to a MaxMind-format city database
  (such as GeoLite2 City, which you download with your own MaxMind licence key) and a session
  without a `timezoneId` gets the timezone of its proxy's exit IP, or of the host's public IP
  without a proxy. Off when the variable is unset. `DefaultBrowserEmulator.geoIpResolver` takes your
  own resolver.
- **Languages and geolocation** _(since 2.0.0-alpha.37, #48)_: `localeFromIp: true` gives a session
  without a `locale` a language of its IP's country (from Unicode CLDR, weighted per session).
  `geolocationFromIp: true` gives a session without a `geolocation` a position within 3 km of its
  IP's location, without granting the permission. Both off by default, per session or through
  `DefaultBrowserEmulator.localeFromIp` and `.geolocationFromIp`.

A setting you pass, or one restored from a user profile, is never replaced, and a failed or slow
lookup never fails a session. See
[Timezone From IP Address](docs/overview/configuration.md#timezone-from-ip).

### `CoreServer` with a shared token

_Since 2.0.0-alpha.36 (PR 67)._

`CoreServer` (exported by `@stag-org/hero-core`) serves a Core over WebSockets. It requires a shared
`authToken` from every client, refuses web page origins that are not allowed, limits message size
and listens on `127.0.0.1` unless told otherwise. The client sends the token with
`connectionToCore: { host, authToken }`.

```js
const server = new CoreServer(new HeroCore(), {
  authToken: process.env.HERO_CORE_AUTH_TOKEN,
  port: 1818,
});
await server.listen();

const hero = new Hero({
  connectionToCore: { host: 'localhost:1818', authToken: process.env.HERO_CORE_AUTH_TOKEN },
});
```

See [Running Core for More Than One Client](docs/advanced-concepts/multiple-clients.md).

### One coherent device per session

_Since 2.0.0-alpha.36 (#18 to #23), screens since 2.0.0-alpha.37._

- `navigator.userAgentData` and the `Sec-CH-UA-*` headers come from one object built from real
  Chrome data, and Chrome answers `getHighEntropyValues` itself (#20).
- A catalog of real devices (`plugins/default-browser-emulator/devices/devices.json`: Windows PCs
  and Macs) supplies the GPU, WebGL values, cores, memory, heap limit, disk and screen, picked by
  operating system and weighted by how common each is (#22, #23). Name one with the user profile's
  `deviceProfile.deviceId`. New device profile fields: `hardwareConcurrency`, `maxHeapSize`,
  `webGl2Parameters`, `webGlExtensions`, `webGl2Extensions`, `webGlShaderPrecisionFormats`.
  `devices/capture-device.html` reads a real machine's values for adding devices.
- A coherence test checks that the page, an iframe, a worker and the request headers report the same
  device (#19). `v26/coherence.cjs` prints the same table for any URL.

### Ad and tracker blocking

_Since 2.0.0-alpha.38 (#58)._ `blockAds: true` (or `{ lists, allow }`) blocks requests that match
filter lists in EasyList syntax (EasyList and EasyPrivacy by default) before they reach the network.
Lists are downloaded only by `pnpm exec hero-ad-blocker update`, never by a session. A blocked
request fails as it does with a browser content blocker, and the resource records the rule in
`blockedBy`. See [Block Ads](docs/overview/configuration.md#block-ads). Network hooks'
`shouldInterceptRequest` now also receives the request's method and headers, and may return
`{ blockedBy, failRequest }` instead of `true`.

### MCP server and page-to-Markdown for AI agents

_Since 2.0.0-alpha.38 (#57)._ New package `@stag-org/hero-mcp`: `pnpm exec hero-mcp` serves Hero's
browsing tools (`navigate`, `snapshot`, `read_markdown`, `click`, `type`, `select`, `scroll`,
`wait_for`, `screenshot`, tabs, cookies) to MCP clients over stdio, or over Streamable HTTP with a
required token. Snapshots give each control a `ref` (Hero's node id) and Markdown is converted in
Node from the page as read in the isolated world. The operator sets proxy, identity, domain rules
and a page budget; the model can't. `select` uses the keyboard; where the arrow keys don't change a
select (Chrome on macOS), it sets the option by script, so the page sees untrusted events, and says
so in its result (#151). See [mcp/README.md](mcp/README.md).

### Unpacked Chrome extensions

_Since 2.0.0-alpha.38 (#62)._ `extensions: ['extensions/my-extension']` loads unpacked extensions
into the session's browser through DevTools (`Extensions.loadUnpacked`), since Chrome 137 ignores
`--load-extension`. Folders must be inside Core's dataDir unless the operator sets
`HeroCore.allowExtensionsOutsideDataDir = true`. Sessions with different extensions never share a
browser. Needs Chrome 146 or newer (the first whose `Extensions.loadUnpacked` takes
`enableInIncognito`; older Chrome loads the extension but never runs it in a session's incognito
context, so Hero refuses the session instead). See
[Unpacked Extensions](docs/overview/configuration.md#extensions).

### Native mode: the machine Hero runs on

_Since 2.0.0-alpha.38 (#45)._ `emulation: 'native'` (or `ULX_EMULATION=native`) makes a session
claim to be the machine Hero runs on, with the Chrome that runs: no injected scripts and no device
overrides, so user agent, client hints, platform, cores, memory, screen and GPU are Chrome's own in
pages, frames and workers. Headless Chrome's `HeadlessChrome` token is replaced, with this machine's
client hints. Network behaviour follows the running Chrome (Linux uses its Chrome version's Windows
data, which has the same header order and HTTP/2 settings). Emulation stays the default. Headless
Chrome before 139 reports an empty `formFactors` client hint in native mode (DevTools can't set it
before 139). On Linux, Chrome before 137 reports the kernel version as `platformVersion`, and native
mode does the same. See [Native Mode](docs/advanced-concepts/native-mode.md).

### Drive a session's browser with Patchright or Puppeteer

_Since 2.0.0-alpha.38 (#55)._ `allowExternalDriver: true` gives the session a browser of its own, in
Chrome's default context, with a debugging port on 127.0.0.1; `hero.getCdpEndpoint()` returns its
WebSocket URL for Patchright's `chromium.connectOverCDP` or Puppeteer's `connect`. Pages the client
opens get the session's identity and go through Hero's network layer. Use Patchright: stock
Playwright and Puppeteer switch on the `Runtime` domain, which a page can detect. Also fixed: a tab
another CDP client opens outside a session's context used to stay paused forever; Hero now lets it
run, without the session's preparation. Core takes `allowExternalDriver` only from a trusted
connection in its own process, or when it sets `HeroCore.allowClientLaunchOptions = true`
([breaking change 13](#13-core-decides-how-chrome-launches)). See
[External Drivers](docs/advanced-concepts/external-drivers.md).

### Headed Chrome on a virtual display

_Since 2.0.0-alpha.37 (#54)._ `displayMode: 'headless' | 'headed' | 'virtual'` (or
`ULX_DISPLAY_MODE`). `virtual` runs headed Chrome on an Xvfb display that Hero starts and stops
itself, so a Linux server with no display can run the real headed browser. Headless stays the
default, and `showChrome: true` is the same as `'headed'`. `docker/Dockerfile` builds an image that
runs this way. See [Display Modes](docs/advanced-concepts/display-modes.md) for what differs between
the modes and what each costs.

_Since 2.0.0-alpha.38 (follow-up to #54)._ In `headed` and `virtual` modes, Chrome drops clicks and
keys sent to a new page before its first frame reaches the screen. Every mouse and keyboard event,
including `page.keyboard` and `page.mouse` in the agent, now waits for that (once per page load, at
most 5 seconds), where Hero used to give up after one second and the agent didn't wait at all.

### Choose the JavaScript world per call

_Since 2.0.0-alpha.37 (#42)._ `getJsValue(path, { world })`, `executeJs({ world }, fn, ...args)` and
the session option `defaultJsWorld` (see
[breaking change 4](#4-getjsvalue-and-executejs-run-in-the-isolated-world)).

### Current TLS fingerprint

_Since 2.0.0-alpha.35 (#6)._ Sessions emulating Chrome 144 or newer send Chrome 155's TLS
ClientHello (uTLS `HelloChrome_155`: trust anchors, ML-DSA signature schemes, the new ALPS
codepoint). Chrome 133 to 143 keep `HelloChrome_133`. Hero's Chrome 158 hello matches real Chrome
158 captures on macOS and Windows, JA4 included.

### For operators and contributors

- **Hero Core as a service** (#153, part): _Since 2.0.0-alpha.38._ `docker/Dockerfile` has a
  `server` target that runs `CoreServer` on port 1818 (`docker/server.js`), with
  `HERO_CORE_AUTH_TOKEN` required (32 characters or more), JSON log lines and a clean stop on
  SIGTERM. A client created without `connectionToCore` connects to `HERO_CORE_HOST` with
  `HERO_CORE_AUTH_TOKEN`. See [Docker Service](docs/advanced-concepts/docker-service.md).
  _Unreleased:_ each release also publishes the image as `ghcr.io/stag-org/hero-core-service`
  (Stag-Org members only), and the `hero-service` command
  (`docker/hero-service.sh`) runs it.
- **`hero-core start`** (#153, part): _Since 2.0.0-alpha.38._
  `pnpm exec hero-core start [--port] [--host]` (a bin of `@stag-org/hero-core`) starts a Core with
  a `CoreServer` and registers its address and token in Hero's hosts file (readable only by the
  user), so `new Hero()` with no options finds it. This replaces what `npx @ulixee/cloud start` did.
  The examples use it.
- **Operator switches from the environment**: _Since 2.0.0-alpha.39._ Each `HeroCore.allow*` switch can be
  turned on where Core starts, without code: `ULX_ALLOW_CLIENT_LAUNCH_OPTIONS`,
  `ULX_ALLOW_ANY_NAVIGATION_SCHEME`, `ULX_ALLOW_DYNAMIC_PLUGIN_LOADING`,
  `ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR`, `ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR` and
  `ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION`. Use them with `hero-core start` and the Docker
  service. A value set in code wins. See
  [Operator switches](docs/overview/configuration.md#operator-switches).
- **Trusted in-process connections**: _Since 2.0.0-alpha.39._ `HeroCore.addConnection(transport, { trusted: true })`
  marks a connection your script makes to a Core in its own process. Such a connection may set
  launch options ([breaking change 13](#13-core-decides-how-chrome-launches)) and create a session
  with a stored session's `sessionId` without its token
  ([breaking change 15](#15-reusing-a-stored-sessions-id-needs-its-token)). `CoreServer` never
  sets it. See
  [A connection in your own process](docs/advanced-concepts/multiple-clients.md#a-connection-in-your-own-process).
- **Stealth Score** (`research/stealth-score/`, the "Stealth Score" workflow): runs Hero and a plain Chrome
  through four open bot detectors (rebrowser-bot-detector, CreepJS, BotD, Brotector) and DoubleAgent
  on loopback, and reports where Hero does worse than the plain Chrome. It also gates a new Chrome
  before it becomes the default. `scripts/run-on-this-machine.sh` and `.ps1` run it on a Mac or
  Windows PC. Never a required check.
- **Leak tests**: `end-to-end/test/stealthLeaks.test.ts` and `stealthBuiltins.test.ts` check what a
  page can observe of the driver (#37).
- **Profiles from your own machines**: `browser-profiler` can collect profiles from real Chrome on
  machines you control (`profile:self-hosted`, `SELENIUM_URLS`) as well as BrowserStack, with
  `BROWSERSTACK_PARALLEL` and `PROFILE_SESSION_TIMEOUT_MINUTES`.
- **Data repositories**: the emulator data, browser profiles and DoubleAgent probes come from
  Stag-Org's forks of Ulixee's data repositories, and the DoubleAgent server is configurable.
- **Releases**: pushing a `v*` tag builds the MITM socket binaries, and the "Publish Packages"
  workflow publishes all `@stag-org` packages from a tag.
- **Tests don't need the public internet** (#119): the suite uses local servers only (a local
  DNS-over-TLS resolver for the DNS tests, reserved `.test` names for made-up sites). Interop checks
  against real services (public resolvers, Google's servers, IP lookup services) are written with
  `networkTest` from `@stag-org/unblocked-agent-testing` and run only when `HERO_NETWORK_TESTS=1`: the
  weekly Test Matrix run sets it, or check "Also run the tests that need the public internet".
- **Repository tools**: `@ulixee/repo-tools` (no release since October 2024) is now
  `@stag-org/repo-tools` in `tools/repo-tools`, published to GitHub Packages for DoubleAgent. Its
  bins are `stag-repo-after-build`, `stag-repo-adjust-paths`, `stag-repo-version-bump` and
  `stag-repo-version-check` (were `ulx-repo-*`).
- **pnpm instead of yarn**: _Since 2.0.0-alpha.38._ The repository and DoubleAgent build with pnpm
  12 (`devEngines` in `package.json` requires the major version only); `yarn.lock` and the bundled
  Yarn 1 are gone. The workspaces are listed in `pnpm-workspace.yaml`, which also lists the
  dependencies whose install scripts may run (`allowBuilds`). Run `pnpm run build`,
  `pnpm --filter <package> run <script>` and `pnpm exec vitest run`. `@stag-org/repo-tools` 1.2.0 reads
  `pnpm-workspace.yaml`. The DoubleAgent server gets pnpm through corepack: run
  `server/provision.sh` again before the next deploy.
- **Isolated install**: _Since 2.0.0-alpha.41, #59._ The repository installs with pnpm's default isolated
  layout instead of `nodeLinker: hoisted`, so a package sees only what its `package.json` declares.
  Lint and Test runs `node tools/repo-tools/bin/undeclared-dependencies-check.js`, which fails when
  a workspace package imports something it doesn't declare (the linter misses type-only imports and
  the folders it leaves out). The tests no longer search every workspace's `node_modules`.
  Run a workspace package's bin through it, for example
  `pnpm --filter @stag-org/unblocked-agent exec install-browser-deps`. `examples/` is a workspace.
- **No `build/` tree**: _Since 2.0.0-alpha.41, #59._ TypeScript compiles in place: `pnpm run tsc` writes each
  `x.js`, `x.d.ts` and `x.js.map` beside its `x.ts` (git ignores them), and packages, tests and
  scripts run from where they are. There is no `copy:build` step, no `package.build.json` and no
  `cd build`: run `pnpm run test` (or `pnpm exec vitest run <path>`) from the root, and package scripts
  such as `pnpm --filter @stag-org/real-user-agents run update` work on the source folders
  directly. `pnpm run tsc` first deletes compiled files whose `.ts` is gone. A `.js` file you write
  yourself is ignored too, so add it once with `git add -f`. `pnpm run lint` lints the sources and
  skips the compiled files. The published packages still come from `pnpm run build:dist` and look
  the same.
- **Research tools in `research/`**: _Since 2.0.0-alpha.41, #59._ DoubleAgent, `double-agent-stacks`, the
  browser profiler, the emulator data builder and the Stealth Score moved to `research/`, a
  workspace of its own with its own lockfile. The root install no longer installs Puppeteer, `pcap`
  or anything else only they use, and product changes don't run their tests. To work on them,
  build the root, then `cd research && pnpm run build`; run their scripts from there (`pnpm
  --filter @stag-org/unblocked-browser-profiler run profile:dom-local`) and their tests with
  `pnpm run test`. They use the product packages from the root's folders, as they are. The emulator
  data submodule is `emulator-data/` (was `browser-emulator-builder/data`): after pulling, run
  `git submodule sync && git submodule update --init`.
- **TypeScript 7.1, Biome and Vitest**: _Since 2.0.0-alpha.41, #340._ The repository compiles
  with TypeScript 7.1 (`tsc` is the native compiler; tools that need TypeScript's compiler API get
  TypeScript 6 as `typescript6`), lints and formats with Biome in place of ESLint and Prettier
  (`pnpm run lint` checks, `pnpm run lint:fix` fixes and formats; the commit that reformatted the
  repository is in `.git-blame-ignore-revs`, so run `git config blame.ignoreRevsFile
  .git-blame-ignore-revs` once), and tests with Vitest in place of Jest. Tests use `vi.fn`,
  `vi.spyOn` and `vi.useFakeTimers`, and `test.fails` in place of `test.failing`. Vitest runs the
  compiled `.js` tests in place: `pnpm run test` compiles first, so run `pnpm run tsc` before
  `pnpm exec vitest run <path>`. Running
  the tests needs Node 22.12 or newer (Hero itself still runs on Node 20). A test file fails when it
  leaves a socket, server, child process or other handle open after its last cleanup, which replaces
  the Jest exit check above. `@stag-org/repo-tools` 2.0.0 carries the shared Biome config and the
  TypeScript 7 tsconfig: see its README, "Moving to 2.0.0".
- **Workspace package names**: _Since 2.0.0-alpha.38._ The private workspace packages are
  `@stag-org/*` too (`@stag-org/hero-testing`, `@stag-org/unblocked-agent-testing`,
  `@stag-org/double-agent-stacks`, `@stag-org/unblocked-browser-profiler` and the rest), so `pnpm
--filter` and imports in tests use the new names. None of them is published. Each package's own
  `CHANGELOG.md` (Ulixee's, generated by lerna) is gone; the root `CHANGELOG.md` is the changelog,
  and `version:bump` no longer writes per-package ones.

---

## Fixes

### Traces a website could see

- Hero no longer switches the Runtime domain on and off to find a frame's execution context, which
  ran a page's `Error.prepareStackTrace` hook. _Since 2.0.0-alpha.37, #38._
- Closed shadow roots are no longer created open and patched in the page; Hero reaches them from its
  isolated world (a page's `composedPath()` is now correct). _Since 2.0.0-alpha.37, #40._
- Isolated-world scripts call back over a DevTools binding instead of `console.debug`; default
  sessions send no `Console.enable` and make no registration request from the page. _Since
  2.0.0-alpha.37, #41._
- Your scripts run in the isolated world by default. _Since 2.0.0-alpha.37, #42._
- Injected scripts have a per-session, ordinary file name and a separate hidden key. _Since
  2.0.0-alpha.37, #43._
- Worker overrides are applied without the Debugger domain or a breakpoint. _Since 2.0.0-alpha.37,
  #44._
- 14 measurable launch flags removed. _Since 2.0.0-alpha.37, #39._
- Chrome sets `hardwareConcurrency` (pages, frames and workers), the network RTT (Chrome 142+) and
  the user agent in pages itself, through the DevTools protocol, so a page finds no replaced getter
  for them. `plugins/default-browser-emulator/README.md` lists every remaining injected script and
  why it stays. _Since 2.0.0-alpha.37, #46._
- HTTP/2 requests carry Chrome's stream priority again (exclusive, weight from the request's
  `priority` header, dependency on the newest open stream at least as urgent), and the connection
  acknowledges the server's SETTINGS after its first request, as Chrome does. Node 24+ had dropped
  the priority fields from every HEADERS frame. _Since 2.0.0-alpha.37, #47._
- A function Hero replaces twice prints its native source from `toString`. _Since 2.0.0-alpha.37,
  #71._
- Event, memory and network information patches are applied once on the prototype and behave like
  Chrome's (wrong receivers throw). _Since 2.0.0-alpha.37, #72 (partly)._
- `console.memory` is rounded as in Chrome: Hero's own read at page start used `performance.memory`,
  whose precise values Chrome then cached for later `console.memory` reads. `jsHeapSizeLimit` is
  rounded when Chrome rounds the other values, and precise (the host's own, when it rounds to the
  emulated limit) when they are precise. Hero reads and patches memory only when the host's heap
  limit rounds differently from the device's (a 4 GB device, or a host with little memory), so
  elsewhere a page's first `performance.memory` read is precise, as in Chrome. _Since
  2.0.0-alpha.38, #72._
- Mouse events report the emulated window's place on the screen: `screenX`/`screenY` of a mouse
  event equal `window.screenX`/`screenY` plus the window frame plus `clientX`/`clientY`, as on a
  real desktop. Chrome takes them from its real window, so on a Linux host Hero moves that window.
  They used to be `clientX + 10` and `clientY + 97` in every session (still so on other hosts).
  Needs Chrome 142 or newer when headless: older headless Chrome reports `clientX` and `clientY`
  whatever its window's place. _Since 2.0.0-alpha.38, #107._
- Fewer replaced functions a page can find (94 in a page and 22 in a worker before, 36 and 19 now,
  macOS profile): Web Bluetooth and Web Share are Chrome's own (see above); the permissions policy
  lists and `viewport.segments` are no longer replaced; `Object.keys` and friends are replaced only
  when a profile needs a reorder; `pdfViewerEnabled` only when Chrome reports something else. The
  screen, `deviceMemory`, `hardwareConcurrency` and `platform` getters give the same answer when
  taken from another frame, polyfilled functions reject prototype cycles as Chrome does, and voices
  no longer redefine `SpeechSynthesisVoice.prototype` on each `getVoices()` call. _Since
  2.0.0-alpha.38, #98._
- Hero's `Proxy`, `SharedWorker` and WebAssembly error classes behave like Chrome's. _Since
  2.0.0-alpha.37, #73._
- Request headers follow Chrome's recorded order; client hints come after `sec-fetch-dest` only
  after a redirect; `priority` stays last. _Since 2.0.0-alpha.37, #70 (partly)._
- `userAgentData`, client hint headers, GPU, cores, memory and screen agree with each other and with
  a real device. _Since 2.0.0-alpha.36, screens since 2.0.0-alpha.37, #18 to #23._
- `Emulation.setLocaleOverride` gets one locale; Chrome 158 and later rejected the list with
  "Invalid locale name" and older Chromes resolved `Intl` to `en`. _Since 2.0.0-alpha.36, #21._
- Hero's input events carry a real mouse's and keyboard's fields: a pressed button reports
  `pressure` 0.5 and its `buttons` bit, a double click is two presses (`detail` 1, then 2, with a
  `click` for each), wheel events happen at the pointer instead of the page's top-left corner, and
  typing a capital or a shifted symbol holds Shift around the key. _Since 2.0.0-alpha.38, #53
  (partly)._
- A request is sent once when it goes over a reused HTTP/1.1 connection that the server answers and
  then closes at once (`Connection: close`). Hero took the closed connection for a dead one and sent
  the request again on a new one, so the website saw it twice. _Since 2.0.0-alpha.38, #165._
- Starting a session with a user profile that holds storage no longer opens a connection to each
  stored site. Chrome preconnected to every stored origin while Hero installed the storage, and Hero
  checked whether the site speaks HTTP/2, so each site saw a TLS handshake from the session's IP at
  every session start. Hero now refuses those preconnects. _Since 2.0.0-alpha.38, #127._
- A page whose server sends `103 Early Hints` gets its hinted resources fetched early, as in Chrome.
  Hero's MITM didn't pass the 103 on, so Chrome only fetched them once the final response arrived,
  and the website could tell from its logs that the hint was ignored. _Since 2.0.0-alpha.38, #259._
- Request headers match Chrome's on the request kinds Hero's recorded orders don't cover: downloads,
  workers' scripts and requests, `<link rel=prefetch>`, speculation rules prefetch and prerender,
  EventSource, `sendBeacon`, reloads and early hints. Hero no longer adds a header Chrome didn't send
  (client hints on a download or a worker's request, a navigation's `Accept` on a download,
  `Sec-Fetch-User` on a reload), no longer replaces a speculative navigation's `Accept` with a
  normal one, and puts `User-Agent` and `Accept-Language` where Chrome does. `hero.request` sends the
  client hints itself. _Since 2.0.0-alpha.38, #258._
- `Sec-Fetch-User` is sent only when Chrome sends it: on a navigation within 5 seconds of a click on
  the page. Since 2.0.0-alpha.38 Hero added `Sec-Fetch-User: ?1` to an https navigation that a script
  started with no click (for example a `location.href` change when a page loads), where Chrome sends
  none. Hero's Chrome had been sending the header as Chrome does: the real-Chrome recordings that
  seemed to show otherwise came from the DoubleAgent runner opening the next page itself.
  _Since 2.0.0-alpha.39, #268._
- `speechSynthesis.getVoices()` marks one voice as the default, as Chrome does: the recorded
  default when it speaks the session's language, else the first voice for that language. Hero
  marked every voice in the session's language as the default (30 voices on macOS for en-US), and
  changed the shared voice data, so one session's locale reached the next. _Since 2.0.0-alpha.38, #264._
- `performance.memory.jsHeapSizeLimit` reports the emulated device's limit on Linux hosts. Chrome on
  Linux reports V8's own limit (4395630592 on a 16 GB machine), where every macOS and Windows Chrome
  158 reports 3760000000, and Hero left it alone because it assumed the host was a Mac or Windows
  machine. _Since 2.0.0-alpha.38, #270._
- `performance.memory.jsHeapSizeLimit` reports the emulated device's limit on macOS hosts with more
  than 32 GB of memory too. Chrome on a 48 GB Mac reports V8's own limit (4395630592), as on Linux,
  where Hero expected the 3760000000 of the 8 to 32 GB machines it has references for, so it left
  the host's limit in place. Hero now patches the limit on any host with more than 32 GB.
  _Since 2.0.0-alpha.39, #304._
- `navigator.mediaCapabilities.decodingInfo()` (files and Media Source), `encodingInfo()` (WebRTC) and
  the WebCodecs `isConfigSupported()` methods answer with the emulated machine's recorded answers for
  each codec (H.264, HEVC, VP8, VP9, AV1, AAC, Opus, FLAC, MP3), in pages and workers. A Linux server
  says it can't encode AAC or decode H.264 power-efficiently, where a Mac says it can. HEVC is only
  claimed when the host's Chrome supports it too, so a page doesn't pick a video it can't play: a
  macOS profile on a Linux server says it has no HEVC.
  In a dedicated worker the WebCodecs methods keep the host's answer: Chrome adds WebCodecs there
  after Hero's worker scripts have run. _Since 2.0.0-alpha.38, #269._
- `canPlayType()`, `MediaRecorder.isTypeSupported()` and `RTCRtpSender.getCapabilities()` answer with
  the emulated machine's lists: a macOS profile records MP4 with AAC, where Chrome on a Linux server
  doesn't. Playing, recording and sending HEVC (H265) is only claimed when the host's Chrome supports
  it too. A type the reference was asked about
  gets its recorded answer, and any other type gets the answer for its container and codecs; a codec
  Hero doesn't know keeps Chrome's answer. The `RTCRtpSender.getCapabilities` script existed but was
  never loaded. A WebRTC offer still lists only the host's codecs. _Since 2.0.0-alpha.38, #282._
- Dedicated, shared and service workers get the emulated system's objects: a macOS profile's
  workers have `BarcodeDetector` and no `Notification.prototype.image`, in macOS's key order. Each
  kind of worker has its own polyfill (`dom-polyfill-workers-when-runtime-linux.json` in the
  emulator data), built from the references' worker dumps against Linux Chrome's. Before, workers
  showed the Linux host's objects. _Since 2.0.0-alpha.38, #271._
- On a macOS host, workers get the emulated system's objects too: a Windows profile's workers have
  `Notification.prototype.image`, as its pages do. The polyfill
  (`dom-polyfill-workers-when-runtime-mac-os-<version>.json`) comes from macOS Chrome's own
  worker dumps, and the host uses the closest macOS version, as for pages. Before, only Linux
  hosts had a worker polyfill. _Since 2.0.0-alpha.39, #305._
- On a Windows host, workers get the emulated system's objects too: a macOS profile's workers have
  `BarcodeDetector` and no `Notification.prototype.image`, as its pages do. The emulator data has
  worker polyfills for macOS and Windows hosts from 2.0.0-alpha.42 on, for Chrome 158. Before,
  workers on those hosts showed the host's objects. _Since 2.0.0-alpha.42, #305._
- Replays (Time Travel, detached elements and their HTML) keep text and attribute values that
  contain `,null`. Replay shortened its recorded rows by rewriting `,null` to `,` in the whole
  text, which also cut it out of strings: `"1,null,2"` came back as `"1,,2"`. _Since 2.0.0-alpha.39, #186._
- A `*` anywhere in a URL pattern given as a string (`blockedResourceUrls`, resource waits,
  interceptors) matches any text, so `https://site.test/api/*/items` works. Before, a `*`
  after a `/` or at the start matched only literal dots, so a wildcard in the middle never matched.
  _Since 2.0.0-alpha.39, #195._
- A network mock (`page.setNetworkRequestInterceptor`, used by Time Travel) that answers with an
  empty body is sent to the page. Before, an empty body sent the request to the live network:
  Time Travel replays fetched empty resources, and scripts it means to skip, from the real site.
  _Since 2.0.0-alpha.39, #196._
- With the MITM cache on (`ULX_MITM_ENABLED_CACHE`), a `304` is answered from the cached copy whose
  etag was sent, even if the shared cache dropped that entry while the request was out. Before,
  the page got an empty `200`. _Since 2.0.0-alpha.39, #197._
- Plugins with an asynchronous `configure` finish it before the browser, browser context or
  browserless network stack starts. Before, startup did not wait for it. A `configure` that fails
  is logged. _Since 2.0.0-alpha.39, #202._
- Messages from Chrome's pipe and from the TLS helper are decoded as whole messages, so a UTF-8
  character split across two reads stays intact; the helper's connection state is now safe across
  its threads. Neither problem was seen in practice. _Since 2.0.0-alpha.39, #198, #199, #200._
- `once()` listeners on Hero, tabs, frames and elements fire once. Before, `once()` never removed
  its listener, so it fired on every event. _Since 2.0.0-alpha.39, #207._
- Two listeners with the same source text (two closures from one factory, or two bound copies of
  one function) on the same event both run. Before, the second was silently dropped. _Since 2.0.0-alpha.39, #208._
- Values a page returns keep their arrays, `Map`s and `Set`s. Before, arrays came back as
  objects keyed `"0"`, `"1"`, and a `Map` threw. _Since 2.0.0-alpha.39, #209._
- A system DNS lookup that times out is no longer cached. Before, one lookup slower than 10 seconds
  made that host fail for every session until Core restarted. _Since 2.0.0-alpha.39, #211._
- The MITM proxy closes Chrome's CONNECT socket when it gives up on the tunnel (proxy closing,
  certificate error, connect error). Before, the socket stayed open. _Since 2.0.0-alpha.39, #212._
- A request fails when its HTTP/2 connection can't be made, instead of waiting forever.
  _Since 2.0.0-alpha.39, #213._
- A user profile whose stored values contain `</script>` restores fully. Before, that origin's
  storage was skipped. An IndexedDB restore error now fails session creation (and frees the session)
  with the error, where before the session never finished starting. _Since 2.0.0-alpha.39, #214, #215._
- Commands a script sends while a `waitForState` check runs reach Core. Before, the check's
  command interception caught them too, and they resolved with the check's values (often
  `undefined`) without running. _Since 2.0.0-alpha.39, #210._
- An exported user profile keeps the IndexedDB records of origins the session has left. Hero keeps a
  copy of an origin's records as they change, since Chrome reads them only through a page of that
  origin. Before, those origins were exported with no records. _Since 2.0.0-alpha.39, #204._
- A chained read of `content`, `rows`, `sizes` or `host` resolves by the element type in the page:
  `await document.querySelector('meta').content` is the meta's string and a `<template>`'s
  `content` a fragment you can query. Before, the chain used one element type's getter for all of
  them, so the meta read (and `table.rows.length`, `link.sizes.length`, and an anchor's `host` read
  through a generic node) returned `null` or `undefined`. _Since 2.0.0-alpha.39, #205._
- Time Travel's DOM state generator replays the last recorded response of a URL, and a session
  database it still reads after its session closed now closes cleanly. Before, the last response
  failed with a `TypeError`, and closing that database threw "The database connection is not open".
  _Since 2.0.0-alpha.39, #201, #203._
- A session that fails to start is closed at once, at whatever stage it failed, including while
  it is built (for example a `userAgent` selector that matches no browser), and so is one whose
  client disconnects while it starts; that client's `createSession` rejects with
  `CanceledPromiseError('Connection closed')`. Before, these kept their browser context and pool
  slot until Core shut down, along with the session id (a retry with the same `sessionId` failed),
  its open database and its log subscription. _Since 2.0.0-alpha.39, #185, #187._
- Browserless sessions count against Core's session limit (`maxConcurrentClientCount`) like any
  other session, but take no browser: at the limit, a new browserless session waits for a slot.
  Before, they were not counted, so a limit of one allowed any number of them. _Since 2.0.0-alpha.39, #190._
- A session closed while it waits for a free slot leaves the queue. Before, it was admitted later
  with nothing to release its slot, and the pool lost that slot for good. Sessions that never took a
  slot are also forgotten when they close. _Since 2.0.0-alpha.39, #188, #189._
- A session whose client `instanceTimeoutMillis` passes while it waits in the client's queue is
  never created, and one Core finishes creating after the caller gave up is closed. Before, both
  went on to run with no owner. _Since 2.0.0-alpha.39, #191._
- Every session records its own logs. Log subscriptions reused ids, so one session closing could
  stop a later session's log recording. _Since 2.0.0-alpha.39, #193._
- A load wait that timed out no longer fails the next wait for the same load status on that frame.
  Before, later waits (and the DOM commands that wait for a load) got the old timeout at once.
  _Since 2.0.0-alpha.39, #192._
- A page that fails to open no longer blocks the next pages and popups in its browser context,
  which waited for it forever. _Since 2.0.0-alpha.39, #194._
- Restarting Core in the same process works: `Core.shutdown()` after a second start closes every
  instance, and a signal still shuts Core down. Before, the second shutdown left an instance
  running and signals no longer stopped it. _Since 2.0.0-alpha.39, #206._
- WebGL `getParameter()` and `getShaderPrecisionFormat()` read their arguments as Chrome does
  (WebIDL `unsigned long`), so `getParameter(37446.5)`, `getParameter('37446')` or
  `getParameter(new Number(37446))` return the emulated GPU. Before, only a plain number did, and
  the others returned the host's GPU. _Since 2.0.0-alpha.38, #172._
- WebRTC hides the real IP everywhere: `JSON.stringify(pc.localDescription)` replaced only its
  first occurrence, and a candidate's `address` getter threw on a candidate without one (Chrome
  returns `null`). _Since 2.0.0-alpha.38, #173._
- Pages keep `HTMLAnchorElement.prototype.hrefTranslate`, which every real Chrome has. Every
  emulated macOS and Windows profile deleted it, because the references come from BrowserStack's
  machines, whose Chrome lacks it, and the step that drops BrowserStack's differences from the
  polyfill skipped deletions. Needs emulator data built after this change.
  _Since 2.0.0-alpha.38, #174._
- Windows 10 and 11 profiles get Windows TCP settings (TTL 128, window 64240). The lookup used
  `windows-10` and the table said `Windows-10`, so Windows sessions kept the host's TCP values.
  _Since 2.0.0-alpha.38, #176._
- `page.evaluate(expression, { isolateFromWebPageEnvironment: true })` runs in the isolated world,
  as `frame.evaluate` does. `Page.evaluate` took `isolatedFromWebPageEnvironment`, which
  `Frame.evaluate` never read, so "isolated" code ran in the page's own world. The old name still
  works and is deprecated. _Since 2.0.0-alpha.38, #177._
- Hero's own page scripts no longer show themselves to a page: an uncaught error or unhandled
  rejection no longer calls the page's `console.error` with "Default error event prevented", the
  scripts no longer call `Array.prototype.at` (which a page can replace to watch them), and
  `self` stays Chrome's accessor (Hero reassigned it, which made it a plain value). Hero no longer
  logs prevented page errors to the console. _Since 2.0.0-alpha.38, #178._
- The `performance` emulator script is gone, with its config key. It set `activationStart` and
  `renderBlockingStatus` on navigation entries, which Chrome 130 and later report themselves on
  Linux, and it redefined the prototype getters on every `getEntries()` call: the getter changed
  identity, returned a value for a foreign object instead of throwing, and a stylesheet in `<head>`
  reported `non-blocking`. _Since 2.0.0-alpha.38, #181._
- `performance.memory.jsHeapSizeLimit` and `console.memory.jsHeapSizeLimit` report the emulated
  device's limit on `http:` pages too; the patch only ran in workers and on `https:` pages.
  _Since 2.0.0-alpha.38, #183._
- Headers named like `Object.prototype` keys pass through the MITM untouched. A request header
  named `constructor` got a 504, a response header `constructor: x` reached the page as
  `function Object() { [native code] }, x`, and `__proto__` headers were dropped. Header objects
  from `parseRawHeaders` and `cleanResponseHeaders` now have no prototype.
  _Since 2.0.0-alpha.38, #180._
- A `SharedWorker` built from a `blob:` URL behaves as in Chrome on Chrome 158: Hero no longer wraps
  its script, so two constructions with the same URL share one worker, the worker's `location` is
  the page's URL, module workers load, and top-level declarations are globals. Chrome 158 holds the
  worker until the emulator ran. Chrome 135 and 130 don't, so there Hero still wraps it, now once
  per URL (so it is still shared) and with the script's top-level scope kept; the worker's
  `location` is the wrapper's. _Since 2.0.0-alpha.38, #182._
- A recorded promise answer that is an array or object is replayed as one, a new copy on each call.
  The emulator data stores it as text (`[aztec,code_128,...]`), and pages got that string: under a
  macOS profile on a Linux host, `BarcodeDetector.getSupportedFormats()` resolved to a string.
  _Since 2.0.0-alpha.38, #175._
- A Windows 11 host is read as Windows 11 (build 22000 and up), not Windows 10, so it gets the
  Windows 11 runtime polyfill. Windows hosts stay unsupported. _Since 2.0.0-alpha.38, #184._
- On a Linux host, a page finds the claimed system's fonts and no others. Before, it found the
  host's fonts (DejaVu, Liberation, Noto and so on) and none of the Mac or Windows ones. Each claimed
  name (Helvetica, Calibri, Hiragino Kaku Gothic ProN...) is now answered by a free look-alike font
  installed under that name, and the host's own fonts are hidden, through a fontconfig file per
  claimed system. Install the fonts on each Linux host (the Docker image has them):
  `sudo apt-get install -y $(node -p "require('@stag-org/default-browser-emulator/lib/fonts/lookalikeFonts').lookalikeFontPackages.join(' ')")`.
  Without them Hero logs a warning with that list and keeps the host's fonts. Sessions that claim
  different systems no longer share a Chrome, so a pool may start one more Chrome per system.
  `ULX_DISABLE_FONT_SETS=true` turns this off. _Since 2.0.0-alpha.39, #265._
- On a macOS or Windows host, a session that claims another system logs `FontSets.hostFontsShow`
  once per claimed system: a page there sees the host's fonts, because only Linux hosts can show
  the claimed system's fonts. To claim another system, run Hero on Linux or in the Docker image.
  A session claiming the host's own system logs nothing. _Since 2.0.0-alpha.41, #345._

### Reliability

- A DNS-over-TLS connection closed with a query pending no longer loops until the heap is full;
  timed-out queries are dropped. _Since 2.0.0-alpha.35._
- DNS-over-TLS queries are re-sent once when the resolver resets the connection, instead of waiting
  5 s for the system resolver. _Since 2.0.0-alpha.36._
- A browser reset on a CONNECT or WebSocket upgrade socket no longer becomes an uncaught
  `ECONNRESET` in the MITM proxy. _Since 2.0.0-alpha.35._
- Chrome is launched once more if it crashes from a signal during startup. _Since 2.0.0-alpha.35._
- `BrowserLaunchError` shows its message, Chrome's exit code or signal and its output. _Since
  2.0.0-alpha.35._
- Launch can no longer hang when Chrome exits while a child process holds the DevTools pipe. _Since
  2.0.0-alpha.36._
- `Target.targetDestroyed` before a detach closes the page, so `all-pages-closed` fires. _Since
  2.0.0-alpha.36._
- `Page.close` during a main-frame swap closes the tab instead of leaving it open. _Since
  2.0.0-alpha.36._
- Chrome's built-in extension service workers are no longer handed to pages (`page.workers`, the
  `worker` event). _Since 2.0.0-alpha.36._
- Clicks on radio buttons and other round controls land inside the control (Chrome 158 hit-tests the
  circle). _Since 2.0.0-alpha.36._
- Google's updater can no longer replace Hero's Chrome on macOS (see
  [breaking change 12](#12-heros-downloaded-chrome-is-re-signed-on-macos)). _Since 2.0.0-alpha.35._
- A certificate failure is reported as a `CertificateError` even when the reason arrives after the
  socket closed. _Since 2.0.0-alpha.36._
- An HTTP/2 connection is shared with another host at the same IP only when its certificate covers
  that host, as in Chrome. _Since 2.0.0-alpha.36._
- `lookupPublicIp` reaches a lookup service with an explicit port through a proxy. _Since
  2.0.0-alpha.36._
- A challenge widget whose frame loads after the page is still found. _Since 2.0.0-alpha.37._
- With `HeroCore.allowDynamicPluginLoading` on, Core finds a plugin a client names by package from
  your app (its main module's folder, then the working directory) when Hero's own packages can't
  see it, as with pnpm's default isolated install. _Since 2.0.0-alpha.41, #59._

### Data and tooling

- Chrome 158 user agents for macOS 13 to 27 and Windows 10 and 11, with Windows 158 patch versions
  (Windows sessions reported `158.0.8127.null` before). _Since 2.0.0-alpha.36._
- macOS 27 ("Golden Gate") maps to `mac-os-27`. _Since 2.0.0-alpha.36._
- Windows `platformVersion` stays within its release's range; the Windows API version table includes
  24H2. _Since 2.0.0-alpha.36._
- The DOM profiler no longer empties the page through `streamHTML()`, skips `EventTarget.when()`,
  saves BigInt values and times out stuck sessions. _Since 2.0.0-alpha.36._
- DoubleAgent reads gzipped profiles when generating probes (the DOM probes came out empty), loads
  `pcap` lazily, builds `pcap` on Node 24, and captures on the configured network interface. _Since
  2.0.0-alpha.36._
- Many intermittent test failures traced to their root cause and fixed (workers, popups, ICE
  gathering, parallel connections, OOP iframes). _Since 2.0.0-alpha.35._
- DoubleAgent and the Stealth Score suites no longer pass what they couldn't check. A user agent
  missing a plugin's data or probes is scored `null` and listed as incomplete (it scored 100), and an
  analyze plugin that fails to load stops the run. The Stealth Score verdict lists a check Hero gave
  no result for as missing, not fixed, and the Chrome gate fails when there is nothing to compare.
  New probes never reuse a saved probe's id; the DOM analyzer no longer flags what the profiler's
  automation removes (`hrefTranslate`); the TCP analyzer allows the references' own values and
  current Linux's window; a single fingerprint sample no longer proves a stable session. The
  profiler reaches BrowserStack over HTTPS only and reads gzip-only profiles; `deploy.sh` stops at
  the first failure, `run.sh` no longer kills every Node process on the server, and the DoubleAgent
  build removes compiled files whose source is gone. _Since 2.0.0-alpha.39, #217 to #221, #225, #226, #231,
  #232, #236, #237._
- The ESM entry points export everything the CommonJS ones do. For example, `CoreServer` can be
  imported from `@stag-org/hero-core`, `LoadStatus` and `HttpResponse` from `@stag-org/hero`, and
  `Core`, `ProxyPool` and the rest from `@stag-org/hero-playground`. `require()` of the agent's
  `index.cjs` no longer throws, and `@stag-org/hero-core` no longer lists `./apis/*` and `./dbs`
  exports that had no files. Published packages leave out compiled tests and AwaitedDOM's 14 MB
  `docs.json`. _Since 2.0.0-alpha.39, #246, #247, #255, #256._
- Build and release tooling: `version-check` fails on a mismatch instead of rewriting the manifests,
  `version-bump` fails when `pnpm` or `lerna` does, the build's file copy takes its exclude and
  dotfile options, the Docker image installs pnpm through npm's integrity check, CI runs on pushes to
  `main` (other branches through their pull request), and the Stealth Score leak probes, now with the
  Patchright session, run on each Chrome the gate compares. _Since 2.0.0-alpha.39, #244, #248, #250, #252,
  #253._
- Every strict type check now also sets `noImplicitAny`. Two public types changed with it: the
  values a navigation loader records in `lifecycle` are now numbers (`Date.now()`), as
  `ILifecycleEvents` already said, instead of `Date` objects, and `IConnectionTransport.close()`
  returns `void`. The `options` of `addEventListener`, `on` and `once` are typed `unknown` instead
  of an implicit `any`. _Since 2.0.0-alpha.39, #245._
- `pnpm run build` installs the `build` folder with `--frozen-lockfile`. The build's copy of
  `pnpm-lock.yaml` lists only what the build's `package.json` files declare (the root keeps `jest`
  and `cross-env`), so a dependency the lockfile doesn't pin now fails the build instead of being
  resolved again. Tests run without `--forceExit`, locally and in CI: a test that leaves a socket,
  server or process open keeps Jest from exiting instead of being hidden. _Since 2.0.0-alpha.39, #251._

Full details for each release are in [CHANGELOG.md](CHANGELOG.md).
