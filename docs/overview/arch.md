# Architecture

This page shows how Stag-Org's Hero fork fits together with the systems built around it: the Chrome
and data pipeline that keeps Hero current, the capture service that runs Hero on AWS, hero-scrape2,
the cdp-snap-ext Chrome extension, and the Java munger that turns every capture into a saved page.

The short version: this repository builds Hero and publishes it as `@stag-org/*` packages. Three
capture lanes record web pages: the production service on AWS, hero-scrape2, and the extension. The
first two drive Chrome through Hero; the extension runs inside a person's own Chrome. Each lane
hands its capture to the munger, which writes the page that is kept.

Contents:

- [The whole system](#the-whole-system)
- [Inside a Hero session](#inside-a-hero-session)
- [Keeping Hero current: Chrome, data and releases](#keeping-hero-current-chrome-data-and-releases)
- [The capture lanes and the munger](#the-capture-lanes-and-the-munger)
- [This repository's layout](#this-repositorys-layout)
- [Tests and checks](#tests-and-checks)
- [Where each piece runs](#where-each-piece-runs)

## The whole system

```mermaid
flowchart LR
  subgraph github["GitHub: Stag-Org"]
    hero["Stag-Org/hero<br/>this monorepo"]
    cv["Stag-Org/chrome-versions<br/>builds Chrome"]
    cb[["ghcr.io/stag-org/chrome-builds<br/>Chrome builds, org only"]]
    cv -- "builds" --> cb
    data["Data repos<br/>browser-profile-data<br/>unblocked-emulator-data<br/>double-agent-probes"]
    pkgs[["GitHub Packages<br/>@stag-org/* and<br/>@stag-org/chrome-N-0"]]
    img[["ghcr.io/stag-org/hero-core-service<br/>Hero Core in Docker, org only"]]
    hero -- "Publish Packages" --> pkgs
    pkgs -- "Core Service Image" --> img
    cb --> img
    cv -- "daily cron" --> pkgs
    data -- "submodules and<br/>emulator data" --> hero
  end

  subgraph profiling["Profiling"]
    bs["BrowserStack<br/>real Chrome on<br/>Windows and macOS"]
    own["Machines we control<br/>real Chrome on a Mac<br/>or a Windows VM"]
    da["DoubleAgent server<br/>on EC2"]
    bs -- "real browsers<br/>visit probes" --> da
    own -- "profile:self-hosted" --> da
  end
  da -- "Profiles workflows" --> data

  subgraph aws["AWS"]
    svc["Production capture service<br/>scraper instances, controller,<br/>Java munger workers, S3"]
  end

  subgraph local["Developer machines"]
    hs2["hero-scrape2<br/>Hero capture service"]
    ext["cdp-snap-ext<br/>Chrome extension"]
    mm["mini-munger<br/>Java"]
    hc["hero-core container<br/>Hero Core and Chrome"]
  end

  pkgs -- "stag-org-hero branch" --> hs2
  img -- "hero-service start" --> hc
  hs2 -- "bundle over stdin" --> mm
  ext -- "bundle over<br/>native messaging" --> mm
```

- **Stag-Org/hero** (this repository) is a fork of the upstream Hero repository (`ulixee/hero`). It
  builds the Hero client, Core, the browser agent, the MITM proxy and the emulators, plus the tools
  that collect browser data: DoubleAgent, the browser profiler and the emulator builder. Changes
  from upstream Hero are listed in [MIGRATING.md](../../MIGRATING.md).
- **Stag-Org/chrome-versions** (public) packages Chrome for Hero. Upstream stopped packaging Chrome,
  so this repository builds every new Chrome major for five operating systems, stores the builds in
  the container registry `ghcr.io/stag-org/chrome-builds` (visible to the organization only), and
  publishes `@stag-org/chrome-<major>-0`. Builds released up to December 2026 stay in the archived
  private repository `Stag-Org/chrome-versions-private`, which the installer falls back to. It also holds copies of the upstream Chrome 135 and 130 builds, published
  as `@stag-org/chrome-135-0` and `@stag-org/chrome-130-0` for the weekly older-Chrome tests.
- **The Hero Core service image** (`ghcr.io/stag-org/hero-core-service`, visible to the organization
  only) is Hero Core and Chrome in a container. This repository builds it from the published packages
  and developers run it on their own machines, for scripts that connect to it
  ([Docker Service](../advanced-concepts/docker-service.md)).
- **The data repositories** hold what real browsers look like: user agents and browser profiles
  (`browser-profile-data`), the per-version data the emulator uses (`unblocked-emulator-data`), and
  DoubleAgent's probe data (`double-agent-probes`).
- **The production capture service** runs on AWS and captures pages for the product. Its scraper
  instances run Hero.
- **hero-scrape2** (Stag-Org/hero-scrape2, private) is the next-generation Hero capture service. Its
  `stag-org-hero` branch runs on this fork.
- **cdp-snap-ext** (private) is a Chrome extension that captures the page a person is looking at, in
  their own browser, with no Hero involved.
- **The mini-munger** is the Java program that reads a capture bundle and writes the saved page. It
  never uses Hero; it only reads bundles.

## Inside a Hero session

```mermaid
flowchart LR
  script["Your script<br/>@stag-org/hero"]
  mcpc["AI agent<br/>via hero-mcp"]
  core["Hero Core<br/>@stag-org/hero-core<br/>sessions, plugins,<br/>session database"]
  agent["Unblocked Agent<br/>CDP browser driver"]
  emu["Emulator plugins<br/>browser emulator,<br/>human emulator"]
  ads["Ad blocker<br/>opt-in"]
  chrome["Chrome<br/>@stag-org/chrome-N-0"]
  mitm["MITM proxy<br/>headers, HTTP/2"]
  go["Go connect binary<br/>TLS ClientHello,<br/>certificate checks"]
  proxy["Upstream proxy<br/>optional, ProxyPool"]
  site[("Website")]

  script -- "commands over WebSocket<br/>or an in-process bridge" --> core
  mcpc -- "MCP tools,<br/>Hero client API" --> core
  core -.-> ads
  ads -. "blocks requests" .-> agent
  core --> agent
  core --> emu
  emu -. "configures" .-> agent
  agent -- "DevTools protocol" --> chrome
  chrome -- "every request" --> mitm
  mitm --> go
  go --> site
  go -. "when set" .-> proxy
  proxy -.-> site
```

- **Client** (`client/`, `@stag-org/hero`) is the API a script uses: `hero.goto`, the awaited DOM,
  tabs, resources. It sends commands to Core and holds no browser itself. See
  [Client vs Core](../advanced-concepts/client-vs-core.md).
- **Core** (`core/`, `@stag-org/hero-core`) owns sessions, runs Core plugins and records every
  session to a SQLite database. Core loads only the plugins registered on it, and a session answers
  only the connection that created it. One Core can serve many clients through `CoreServer`; see
  [Multiple clients](../advanced-concepts/multiple-clients.md).
- **Where Core runs.** `new Hero()` connects to a Core that is already running. `pnpm exec hero-core
  start` runs a local one that it finds on its own. The Docker service image runs Core and Chrome in a
  container (amd64 and arm64) that clients reach through `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN`
  ([Docker Service](../advanced-concepts/docker-service.md)). A script can also run Core in its own
  process, as `@stag-org/hero-playground` does.
- **Unblocked Agent** (`agent/main/`) launches Chrome and drives it over the DevTools protocol:
  pages, frames, workers, input, isolated worlds.
- **Emulator plugins** (`plugins/`) decide what the browser claims to be. The browser emulator picks
  a real user agent and applies that browser's fonts, GPU, client hints, timezone and locale, using
  the data in `emulator-data`. Each session takes its screen, pixel ratio and window
  from a real product of the emulated device. Workers get DOM polyfills so they show the emulated
  machine's objects, and media and codec queries and WebRTC answer as the emulated machine does. The human emulator moves the mouse and
  types like a person. The ad blocker (`plugins/ad-blocker/`, opt-in) blocks ads and trackers from
  filter lists.
- **MCP server** (`mcp/`, `@stag-org/hero-mcp`) is another client: it lets an AI agent drive a Hero
  session over the Model Context Protocol ([docs](../advanced-concepts/mcp-server.md)).
- **MITM proxy** (`agent/mitm/`) sits between Chrome and the network. It puts headers in the real
  browser's order, speaks HTTP/2 the way Chrome does, and lets Hero see every request and response
  body.
- **Go connect binary** (`agent/mitm-socket/`) opens the TLS connection to the website with the
  ClientHello of the Chrome being emulated, and verifies the website's certificate the way Chrome
  does. On HTTP/2 connections it also writes Chrome's stream priority into each HEADERS frame, which
  Node 24+ no longer sends. Each release publishes prebuilt binaries.
- **Upstream proxy** is optional. With none, websites see the host's own IP address, which on AWS is
  a datacenter address. [docs/PROXY.md](../PROXY.md) covers single proxies, provider gateways
  and the ProxyPool.

## Keeping Hero current: Chrome, data and releases

Chrome now ships a new major every two weeks. Hero stays believable only if each new Chrome is
packaged, profiled on real machines, and turned into emulator data before it becomes the default.

```mermaid
flowchart TB
  dash["Chromium Dash and<br/>Google's update service"]
  cron["chrome-versions<br/>daily cron"]
  chpkg[["@stag-org/chrome-N-0<br/>@stag-org/chrome-app"]]
  bs["BrowserStack<br/>real Chrome N"]
  da["DoubleAgent server"]
  profiles["Profiles and<br/>Profile:DOM workflows"]
  bpd["browser-profile-data"]
  emdata["Emulator Data workflow"]
  ued["unblocked-emulator-data"]
  gate["Stealth Score<br/>new-Chrome gate"]
  default["New default Chrome<br/>in Hero"]

  dash --> cron --> chpkg
  bs --> da --> profiles
  chpkg --> profiles
  profiles --> bpd --> emdata --> ued
  ued --> gate
  chpkg --> gate
  gate --> default
```

1. **Package Chrome.** `Stag-Org/chrome-versions` checks every day for new stable Chrome builds,
   stores the builds for each operating system in `ghcr.io/stag-org/chrome-builds`, and publishes
   `@stag-org/chrome-<major>-0` once every OS has a build. Google no longer serves installers for
   older Chromes, so its "Mirror Ulixee Releases" workflow copies the upstream builds instead (Chrome
   135 and 130 so far). Hero installs and looks up `@stag-org/chrome-N-0`
   packages only.
2. **Profile real browsers.** The `Profiles` workflow sends real Chrome on BrowserStack (Windows and
   macOS) to the DoubleAgent server, which records what each browser sends and exposes: headers,
   TLS, HTTP/2 settings, DOM properties. `profile:self-hosted` does the same with Chrome on machines
   we control, such as a Mac or a Windows VM
   ([research/browser-profiler/self-hosted](../../research/browser-profiler/self-hosted/README.md)); a browser can have
   reference profiles from several machines (`<browser>@<machine>`, for example `@m4-pro`).
   `Profile:DOM` dumps the DOM of Linux Chrome in Docker, and of BrowserStack browsers when asked.
   Results land in `browser-profile-data`. `DA Probes` turns those profiles into DoubleAgent's probe
   data (`double-agent-probes`); it is scheduled nightly but runs on schedule only when the
   repository variable `DATA_PIPELINE_ENABLED` is `true`, and always when started by hand.
3. **Build emulator data.** The `Emulator Data` workflow turns those profiles into the per-version
   data in `unblocked-emulator-data`, which this repository includes as a submodule.
4. **Gate the new default.** The `Stealth Score` workflow runs Hero and a plain Chrome through open
   bot detectors and DoubleAgent on loopback, and fails only where Hero does worse than plain
   Chrome. A new Chrome becomes the default after it passes.
5. **Release.** The `Release` workflow is started by hand from main (a dry run unless told
   otherwise). It first checks that the version is new and set in every published package, that
   `CHANGELOG.md` has it, that `MIGRATING.md` has nothing still marked Unreleased, and that the Test
   Matrix passed on the commit's code (for a Markdown-only commit, on the last tested commit before
   it). It then builds the Go connect binaries, pushes the `v<version>` tag, creates the GitHub
   release, and calls `Publish Packages`, which publishes the `@stag-org/*` packages to GitHub
   Packages and calls `Publish repo-tools`. See [RELEASING.md](../../RELEASING.md). The `Rsync` workflow deploys the DoubleAgent server
   code. The server's EC2 instance is stopped between uses; the `DA Server` workflow starts and
   stops it through an IAM role that trusts GitHub's OIDC token (`research/double-agent/server/README.md`).

Installing `@stag-org` packages needs an `.npmrc` that maps `@stag-org` to
`https://npm.pkg.github.com` and a GitHub token with `read:packages`. Installing a Chrome package
downloads its build from `ghcr.io/stag-org/chrome-builds` with the same kind of token.

## The capture lanes and the munger

All three lanes aim at the same output: a saved copy of the page as the visitor saw it, with its
stylesheets, images and fonts. They differ in where the browser runs and who drives it.

```mermaid
flowchart LR
  subgraph lanes["Capture lanes"]
    svc["Production service<br/>Hero on AWS scraper<br/>instances"]
    hs2["hero-scrape2<br/>Hero driving the<br/>machine's Chrome"]
    ext["cdp-snap-ext<br/>the person's own Chrome"]
  end

  workers["Java munger workers<br/>on AWS"]
  s3[("S3<br/>saved pages")]
  hr["HeroReceiver"]
  br["Extension receivers"]
  hb["handleBundle<br/>mini-munger"]
  out["Munged page<br/>index.html.gz"]
  post["Hero renders the saved<br/>page: overlays, screenshot"]

  svc -- "page and asset list;<br/>workers fetch assets<br/>from the instance" --> workers
  workers --> s3
  hs2 -- "bundle and<br/>content-addressed assets" --> hr
  ext -- "bundle" --> br
  hr --> hb
  br --> hb
  hb --> out
  s3 -. "planned" .-> post
```

### Production capture service (AWS)

- Scraper instances on EC2 run a Node server (hero-scrape) that drives Hero. A controller hands out
  work, and Java munger workers send each URL to a scraper instance.
- Hero's MITM saves the page's subresources to disk as Chrome requests them. The scraper returns the
  page and a list of those resources; the munger workers fetch the resources from the scraper
  instance inside the VPC and save the finished page to S3.
- The instances are built as AMIs and deployed by AWS pipelines from private repositories.
- Because Hero runs on AWS, websites see a datacenter IP address unless an upstream proxy is set.

### hero-scrape2

- A capture service (`GET /capture?url=`) that drives the machine's own installed Chrome through
  Hero, with Hero's browser emulation switched off. It uses Hero for one thing: the MITM, which sees
  every subresource request and body.
- It runs two Hero Cores in one Node process: a long-lived page that parses CSS with Chrome itself,
  and one fresh Hero session per capture. Its capture plugin runs inside Core and talks to Chrome
  over the DevTools protocol.
- Its output is the same bundle format the extension writes, so the munger handles both lanes with
  the same code. Assets are saved content-addressed and listed in a `manifest.json`.
- It runs on developer Macs under PM2 today; an EC2 deployment is planned. The `stag-org-hero`
  branch moves it from `@ulixee/*` 2.0.0-alpha.34 to this fork's `@stag-org/*` 2.0.0-alpha.37.

### cdp-snap-ext

- A Manifest V3 Chrome extension that captures the page a person is viewing, in their own browser,
  through `chrome.debugger` (the DevTools protocol from inside Chrome). There is no Hero, no proxy
  and no emulation: the browser is real.
- It streams its bundle to the Java side over Chrome native messaging (a local process reading
  stdin). A production path that uploads to S3 through pre-signed URLs is designed.
- Its canary pages (`test-harness/`) are the shared test corpus: hero-scrape2 is measured against
  the same pages.

### The munger

- Java code that reads a capture bundle (page structure, frames, stylesheets and asset references)
  and writes the saved page, `index.html.gz`, with its assets.
- `HeroReceiver` is the entry point for hero-scrape2 and the extension's receivers are the others;
  all of them call the same `handleBundle`. The munger never imports or runs Hero, so a Hero upgrade
  cannot break it as long as the bundle format stays the same.
- Parity is checked by munging the same canary page from two lanes under a fixed random seed and
  comparing the output byte for byte.

## This repository's layout

- `client/`: `@stag-org/hero`, the client API.
- `core/`: `@stag-org/hero-core`, sessions, plugins, `CoreServer`, the session database.
- `agent/main/`: `@stag-org/unblocked-agent`, the Chrome driver.
- `agent/mitm/`: `@stag-org/unblocked-agent-mitm`, the MITM proxy.
- `agent/mitm-socket/`: `@stag-org/unblocked-agent-mitm-socket`, the Go connect binary and its Node
  wrapper.
- `plugins/`: `@stag-org/default-browser-emulator`, `@stag-org/default-human-emulator`,
  `@stag-org/execute-js-plugin`, `@stag-org/ad-blocker-plugin`.
- `mcp/`: `@stag-org/hero-mcp`, the MCP server.
- `awaited-dom/`: `@stag-org/awaited-dom`, the typed DOM classes the client exposes.
- `specification/`, `interfaces/`, `commons/`, `net/`, `js-path/`: shared types, utilities and
  transport.
- `real-user-agents/`: `@stag-org/real-user-agents`, the list of real browsers and operating systems
  Hero can be.
- `timetravel/`: replays recorded sessions.
- `playground/`: `@stag-org/hero-playground`, Client and Core in one package.
- `research/browser-profiler/`: collects browser profiles (the `Profiles` and `Profile:DOM` workflows).
- `research/browser-emulator-builder/`: turns profiles into emulator data, written to `emulator-data/`
  (the `unblocked-emulator-data` submodule, at the root because the product reads it).
- `research/double-agent/`, `research/double-agent-stacks/`: the DoubleAgent detection server and its test stacks;
  `probe-data/` is the `double-agent-probes` submodule.
- `research/stealth-score/`: the Stealth Score suite.
- `end-to-end/`: end-to-end tests, including the automation-leak probes.
- `docker/`: the Hero image; the Hero Core service image with its server, health check and checks; and
  `hero-service.sh`, the `hero-service` command that runs that image on a developer's machine.
- `testing/`: shared test helpers and fixtures; `examples/`: example scripts.
- `tools/`: `repo-tools` (build, lint and version tools) and `docs-server` (the local docs site).
- `v26/`: the record and check scripts of the move to Node 26 and `@stag-org`.
- `docs/`: user documentation; `pnpm docs:dev` serves it at http://127.0.0.1:4000. `MIGRATING.md`,
  `CHANGELOG.md`, `RELEASING.md` and `SECURITY.md` sit at the root.

## The product and the research tools

The repository holds two halves (#59). The product is the root workspace; the research tools are the
`research/` workspace, with their own install and lockfile, and use the product packages from the root's
folders (`research/pnpm-workspace.yaml`'s `link:` overrides):

- **The product**, what users install: `client`, `core`, `agent/*`, `plugins/*`, `commons`, `net`,
  `specification`, `interfaces`, `js-path`, `timetravel`, `plugin-utils`, `playground`, `mcp`, and
  the library part of `real-user-agents` (`index.ts`, `lib/`, `data/`, `interfaces/`).
- **The research tools**, which make the data the product ships: `research/double-agent/*`,
  `research/double-agent-stacks`, `research/browser-profiler/*`, `research/browser-emulator-builder`,
  `research/stealth-score`, and the import scripts
  of `real-user-agents` (`scripts/`, `data-generators/`, which use BrowserStack and Selenium as
  devDependencies only).

The product depends on the research half only through data:

- `plugins/default-browser-emulator` reads the emulator data from `emulator-data`
  (the `unblocked-emulator-data` submodule), through `paths.json` (rewritten for
  `build-dist/`).
- `plugins/default-browser-emulator` imports the `@stag-org/real-user-agents` library and its
  JSON data. The library's runtime dependencies are `commons`, `specification`, `compare-versions`
  and `ua-parser-js`, all on the product side.

Biome enforces this: product files may not import `@double-agent/*`, the profiler, the emulator
builder, `double-agent-stacks` or the `real-user-agents` scripts (the `noRestrictedImports`
override in `biome.jsonc`). `stealth-score` and the tests are not product code and may use
DoubleAgent.

## Tests and checks

- **Test Matrix** (`lint-and-test.yml`): lint, build and the Vitest suites on Linux for every push
  and pull request; macOS on demand; Windows only when started by hand; older Chrome versions and
  the tests that need the public internet every Monday. On Linux, Vitest runs in five parallel jobs:
  three headless and two on a virtual display. A workflow-rules job tests the workflows themselves.
  Pushes and pull requests that change only documentation (Markdown files, `docs/links.yaml`) skip
  it, and so does the built-Javascript branch (`js-branch.yml`). A pull request that changes only
  workflows skips the Vitest jobs; a push to main never does, and every commit on main gets a
  complete run, because a release needs a passing run on its own commit.
- **Stealth Score** (`stealth-score.yml`): open bot detectors and DoubleAgent against Hero and a
  plain Chrome, all on loopback, plus Hero's leak probes. Runs only when started by hand (also before
  a new Chrome becomes the default). It is never a required check.
- **DA Check** (`double-agent-check.yml`): checks that the DoubleAgent server is up and answering;
  run on demand and after a server deploy.
- **Check Docs** (`docs-links.yml`): checks the links in `README.md` and `docs/`, and that the
  README support matrix matches the repository's data. Runs on every push, docs-only ones included.
- **MITM socket install (no Go)** (`mitm-socket-install.yml`): checks that the prebuilt Go connect
  binary installs on each OS without Go, on pull requests that change the installer.

- **Core Service Image** (`core-service-image.yml`): builds the Hero Core service image for amd64 and
  arm64 and checks each, on pull requests that change it. A release, or a run started by hand with
  `publish`, also publishes it.

## Where each piece runs

- **GitHub Actions**: builds, tests, Stealth Score, the data workflows, releases and the Hero Core
  service image.
- **GitHub Packages**: the `@stag-org/*` packages and `@stag-org/chrome-N-0`.
- **Wherever Hero runs**: Core as a local process started with `hero-core start`, in the script's own
  process, or in the Docker service's `hero-core` container, with Chrome, Xvfb and `CoreServer`. Clients
  reach the container on port 1818 through `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN`.
- **GitHub releases**: Go connect binaries (this repository), and Chrome builds released up to
  December 2026 (the archived `Stag-Org/chrome-versions-private`).
- **GitHub Container Registry**: Chrome builds (`ghcr.io/stag-org/chrome-builds`) and the Hero Core
  service image (`ghcr.io/stag-org/hero-core-service`), both organization only.
- **AWS (EC2, S3)**: the production capture service, and the DoubleAgent server used for profiling,
  which is started only for profiling runs.
- **BrowserStack**: real Chrome on Windows and macOS for profiling.
- **Developer Macs**: hero-scrape2, the extension and the mini-munger, while those lanes are being
  built, and the `hero-core` container when a script needs it.
