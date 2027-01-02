# Hero on Node 26 + Chrome 143

This work was done on the `node26-chrome143` branch of [Stag-Org/hero](https://github.com/Stag-Org/hero) (a fork
of [ulixee/hero](https://github.com/ulixee/hero)) and merged into `main` in December 2026 (issue #2). It makes the Hero monorepo build and run on Node.js 26 (Active LTS
since 2026-10-28), moves Hero's default browser from Chrome 139 to Chrome 143, and renames the published
packages from `@ulixee/*` to `@stag-org/*` for GitHub Packages. This folder holds the scripts used to check
that, plus a postinstall patch for people who use upstream's npm-published `@ulixee` `2.0.0-alpha.34` packages.

## What the branch changes

| File | Change | Why |
|---|---|---|
| `core/package.json` | `better-sqlite3` `^11.1.2` → `^12.10.0` | 11.x has no Node 26 binary and fails to compile against Node 26's V8 (`PropertyCallbackInfo::This`, `Object::GetPrototype`, `Context::GetIsolate` were removed). 12.10.0 added Node 26 prebuilds. |
| `agent/main/package.json` | `@ulixee/chrome-139-0` → `@ulixee/chrome-143-0` | 143 is the newest Chrome with Ulixee emulation data (`emulator-data` already has it; `real-user-agents/data` lists agents up to 148). |
| `package.json`, `agent/testing/package.json` | `engines.node` `>=18` → `>=20` | `better-sqlite3` 12 no longer supports Node 18. |
| `yarn.lock` | Chrome 143, `better-sqlite3` 12.11.1, `yargs` 17.7.2 → 17.7.3 | yargs 17.7.2 can't be loaded via `require('yargs/yargs')` on Node 26 (its extensionless CommonJS file sits in a `"type": "module"` package, which Node 26 now runs as ESM). 17.7.3 fixes that. Nothing else in the lockfile moved. |
| `research/double-agent-stacks/data/external/userAgentConfig.json` | `chrome-139-0, chrome-138-0` → `chrome-143-0, chrome-142-0` | What `syncLatestAgentIds.ts` writes for the new default browser. |
| `.github/workflows/lint-and-test.yml` | Test matrix runs Node 26 only (was 20 and 22), including the older-Chrome jobs; `PUPPETEER_SKIP_DOWNLOAD`; lint runs on the Ubuntu job again | Lint was tied to Node 18, which upstream had already dropped from the matrix, so it had stopped running. It passes on Node 26 (662 files, 0 errors). Puppeteer: see "Known Node 26 issues" below. |
| `agent/main/lib/MacChromeBundle.ts`, `agent/main/lib/Browser.ts` | On macOS, before launch, Hero's downloaded Chrome gets the bundle ID `org.ulixee.chrome` and is re-signed ad hoc | Otherwise GoogleUpdater takes it for the Mac's Google Chrome and replaces it with the current release. See "The Hero fix" below. |
| `.github/workflows/{js-branch,double-agent-probes,double-agent-rsync,emulator-data,profile-doms,new-profiles}.yml` | `node-version` `18`/`20` → `26`; `PUPPETEER_SKIP_DOWNLOAD` | None of these jobs runs DoubleAgent's puppeteer runner. |
| `.nvmrc` | `20` → `26` | |
| `tsconfig.json`, `tsconfig.dist.json` | exclude `v26` | Keeps this folder out of `build/`. |

### Stag-Org namespace

| What | Change |
|---|---|
| Package names | The 17 published packages are now `@stag-org/*`: `commons`, `net`, `js-path`, `hero`, `hero-core`, `hero-interfaces`, `hero-playground`, `hero-plugin-utils`, `hero-timetravel`, `real-user-agents`, `default-browser-emulator`, `default-human-emulator`, `execute-js-plugin`, `unblocked-agent`, `unblocked-agent-mitm`, `unblocked-agent-mitm-socket`, `unblocked-specification` (1,676 references in 485 files). `commons` and `net` count because `package.dist.json` publishes them. Unchanged: the private workspace packages (`@ulixee/hero-testing`, `@ulixee/double-agent-stacks`, …), Ulixee's own packages this repo depends on (`@ulixee/chrome-143-0`, `awaited-dom`, `chrome-app`, `repo-tools`), and the changelogs. |
| Publishing | Each published `package.json` has `publishConfig.registry` set to `https://npm.pkg.github.com`; the root `package.json`'s `repository` (copied into every published package) is `Stag-Org/hero`; `.npmrc` and `research/double-agent/.npmrc` map `@stag-org` to GitHub Packages, like other Stag-Org repos. |
| Data repos | `.gitmodules`, the data workflows, `research/browser-profiler/main/scripts/cloneData.ts` and `default-browser-emulator/bin/downloadData.ts` use the Stag-Org forks of `browser-profile-data`, `double-agent-probes` and `unblocked-emulator-data`. |
| Server | `collect-controller`'s `prod` script no longer hardcodes Ulixee's domains, `research/double-agent/.env.defaults` no longer names Ulixee's server, `research/browser-profiler/.env.defaults` points at `localhost`, and the workflows take the server from repository secrets (below). `js-branch.yml` pushes its `-built-js` branch to this repo instead of `ulixee/hero`. |

## Known Node 26 issues this branch does not fix

- **DoubleAgent's puppeteer (23.x) can't install its browser on Node 26.** Its unzip step (`extract-zip` 2.0.1 /
  `yauzl` 2.10) stalls partway through Chrome's archive and the process exits silently, leaving a broken
  `~/.cache/puppeteer`. It works on Node 24. Puppeteer only dropped `extract-zip` in v25, so the fix would be a
  three-major upgrade of `double-agent-stacks`. Build with `PUPPETEER_SKIP_DOWNLOAD=1` on Node 26; Hero and its
  Jest tests don't use puppeteer.
- **`pcap` (optional, DoubleAgent's TCP plugin) doesn't compile** against Node 26's V8 (old NAN bindings). pnpm
  skips it because it's optional.
- **Warnings, not errors:** Node prints `DEP0169` (`url.parse()` in `lookupPublicIp.ts`). Node 24.2 and 22.23
  removed HTTP/2 priority signalling (`DEP0194`); Hero no longer passes priority options to Node, and the MITM
  socket writes Chrome's stream priority into each HEADERS frame itself (#47).

## Running the data workflows on Stag-Org

The DA Probes, Emulator Data, Profiles, Profile:DOM and Rsync workflows refresh browser profiles and emulator data.
Upstream ran them with Ulixee's own credentials and server, which a fork can't use. To run them here:

**Repository secrets** (Settings → Secrets and variables → Actions):

| Secret | What |
|---|---|
| `DATA_REPOS_PUSH_TOKEN` | A fine-grained token with Contents: read and write on `Stag-Org/hero` and the three Stag-Org data repos (the data workflows check them out and commit to them) |
| `CHROME_BUILDS_READ_TOKEN` | A classic token with only `read:packages`, which `@stag-org/chrome-app` uses to download Chrome from `ghcr.io/stag-org/chrome-builds` |
| `BROWSERSTACK_USER`, `BROWSERSTACK_ACCESS_KEY` | A BrowserStack Automate account (Profiles, Profile:DOM) |
| `SSH_KEY`, `KNOWN_HOSTS` | A private key that can log in as root on your DoubleAgent server, and that server's host key (Rsync) |
| `DA_CONTROLLER_TOKEN` | A long random value (`openssl rand -hex 32`). collect-controller answers only requests that carry it; Rsync writes it to the server, and Profiles, Profile:DOM, DA Check and DA Server send it |
| `DA_SERVER` | Your DoubleAgent server's IP address, e.g. `203.0.113.10` (Rsync: where to copy and restart DoubleAgent) |
| `DA_COLLECT_CONTROLLER_HOST` | Its collect-controller, e.g. `http://da.example.com:3000` (Profiles, Profile:DOM: the BrowserStack browsers get their test assignments from it) |
| `DA_MAIN_DOMAIN`, `DA_CROSS_DOMAIN` | Its two domains (DA Server, Rsync and DA Check check them; Profiles and Profile:DOM name them so their logs mask them). The four DoubleAgent addresses are secrets so the public logs show `***` for them |

**The DoubleAgent server** (the code is `research/double-agent/` in this repo; `pnpm run prod` runs `collect-controller`).
[`research/double-agent/server/README.md`](../research/double-agent/server/README.md) has the scripts that set it up, deploy it and check it:

- A Linux machine with root (the TCP plugin captures packets) and ports 80, 443 and 3001–20000 open, plus 3000 for
  the machines that run assignments (see the server README's "collect-controller's token").
- Node 24 via nvm, plus pnpm, pm2 and `libpcap-dev`. Not Node 26: the `pcap` module doesn't compile on it.
- Four hostnames pointing at it: a main domain, `sub.` and `tls.` names under it, and one on a different
  registrable domain for the cross-site tests. Let's Encrypt certificates in `/etc/letsencrypt/live/<MAIN_DOMAIN>`
  (also covering the sub and cross-site names, since the HTTP servers use it for all three) and
  `/etc/letsencrypt/live/<TLS_DOMAIN>`.
- `~/double-agent/.env` with `MAIN_DOMAIN`, `SUB_DOMAIN`, `TLS_DOMAIN` and `CROSS_DOMAIN`. The build copies it next
  to the code and it overrides `.env.defaults`; Rsync doesn't overwrite it.
- `~/.npmrc` with a token that can read Stag-Org's packages (`//npm.pkg.github.com/:_authToken=…`). DoubleAgent
  installs `@stag-org/commons` and friends from GitHub Packages when it's built outside the monorepo, so
  **publish the packages first**. The Rsync workflow's own build step has the same need.

Scheduled workflows only run from the default branch (and GitHub may want them enabled in the Actions tab of a
fork). Since this work was merged into `main`, the four scheduled data workflows (DA Probes, Profiles, Profile:DOM,
Emulator Data) skip their scheduled runs unless the repository variable `DATA_PIPELINE_ENABLED` is `true`, because
without the secrets and variables above they fail. Manual runs (Run workflow in the Actions tab) always run. Set
the variable once the `DATA_REPOS_PUSH_TOKEN` secret, BrowserStack credentials and DoubleAgent server exist (issue #3).

## Publishing to GitHub Packages

All 17 packages were published as `2.0.0-alpha.34` on 2026-12-03, under the `latest` tag as upstream did (npm 11
refuses a prerelease version without an explicit `--tag`). GitHub made them **internal**, like every other
`@stag-org` package: members of the organization can install them; nobody else can see them. They are linked to
this repo. The version matched upstream's so that `@stag-org/unblocked-agent-mitm-socket` could download its prebuilt Go
binary from ulixee/hero's `v2.0.0-alpha.34` release. The Go code has since changed (Chrome 155 ClientHello), so the
next publish needs a version bump and Stag-Org's own binaries: see "Releasing the MITM socket binary" below. GitHub
Packages won't accept the same version twice.

How it was done:

```bash
node .yarn/releases/yarn-1.22.22.cjs build:dist    # build-dist/<package>/ with each final package.json
cd build-dist/<package> && npm publish --tag latest  # for each of the 17, with a write:packages token in ~/.npmrc
```

`build-dist/package.json` also has upstream's `dist` script (lerna-lite `publish from-package`), which publishes
whatever isn't on the registry yet; that wasn't used.

To use them in another project, add `@stag-org:registry=https://npm.pkg.github.com` and a token with
`read:packages` to its `.npmrc`, then `pnpm add @stag-org/hero-playground` (or `@stag-org/hero` +
`@stag-org/hero-core`). They already carry Chrome's emulation data. pnpm runs dependencies' install scripts
only for packages you allow, and Hero needs three of them: `better-sqlite3`, `@stag-org/unblocked-agent-mitm-socket`
and the `@stag-org/chrome-N-0` package. Allow them with `pnpm approve-builds`, or list them under `allowBuilds`
in your `pnpm-workspace.yaml`.

## Releasing the MITM socket binary

`@stag-org/unblocked-agent-mitm-socket`'s install script downloads the Go `connect` binary and `connect.checksum`
from `https://github.com/Stag-Org/hero/releases/download/v<package version>` (override with
`ULX_MITM_SOCKET_RELEASES_URL`). If that release doesn't exist it builds the binary with Go 1.27+ when Go is
installed, and fails otherwise. Ulixee's `v2.0.0-alpha.34` binaries send Chrome 133's ClientHello for every Chrome
from 133 up, so they are wrong for Chrome 144+ and the fork no longer uses them.

To release, follow [RELEASING.md](../RELEASING.md): a release pull request bumps the versions, then one run of the
**Release** workflow builds `connect_<version>_{linux,mac,win}_{x86_64,arm64}.gz` and `connect.checksum` with
GoReleaser, pushes the tag, creates the GitHub release and publishes the packages. The repository is public, so
installs download the binary without a token.

## Stag-Org's Chrome packages (`Stag-Org/chrome-versions`)

Ulixee stopped packaging Chrome at 148 (npm packages stop at 144), so Stag-Org builds its own from
[Stag-Org/chrome-versions](https://github.com/Stag-Org/chrome-versions), a private fork of `ulixee/chrome-versions`
(issue #4):

- A daily workflow records the stable Chrome for Windows, macOS and Linux in `versions.json`, then builds
  `chrome_<version>_<os>.tar.gz` release assets for Chrome 159 and later and publishes
  `@stag-org/chrome-<major>-0` and `@stag-org/chrome-app` to GitHub Packages once every OS has a build.
- Chrome builds are private. Since `@stag-org/chrome-app` 1.3.0 the downloader fetches them from the container
  registry `ghcr.io/stag-org/chrome-builds`, falling back to the release assets, with a token: the first of
  `CHROME_VERSIONS_TOKEN`, `GITHUB_PACKAGES_TOKEN`, `GITHUB_TOKEN`, `GH_TOKEN`, `NODE_AUTH_TOKEN`, or the
  `//npm.pkg.github.com/:_authToken` line of an `.npmrc`. A classic token with `read:packages` works for both the
  package and the download; Hero's CI uses the `CHROME_BUILDS_READ_TOKEN` secret.
- Hero looks up `@stag-org/chrome-N-0` first and falls back to `@ulixee/chrome-N-0`, so the older versions the test
  matrix uses (120, 130, 135) and the current default `@ulixee/chrome-143-0` still work. The default moves to
  159 in #7, once there is emulation data for it (#5). _Since #131, the weekly 130 and 135 runs install
  `@stag-org/chrome-130-0` and `@stag-org/chrome-135-0` (Ulixee's builds copied into Stag-Org/chrome-versions),
  so nothing in the repository installs a `@ulixee/chrome-*` package any more._
- Hero itself depends on `@stag-org/chrome-app`, so installing this repository needs the GitHub Packages token in
  `~/.npmrc` too (CI writes one in each workflow).

```bash
pnpm add @stag-org/chrome-159-0 --allow-build=@stag-org/chrome-159-0   # with @stag-org:registry and a token in .npmrc
ULX_DEFAULT_BROWSER_ID=chrome-159-0 node v26/which-engine.cjs   # finds it; reports missing data until #5
```

## Building on Node 26

The repository uses pnpm 12 (`devEngines` in `package.json`). Node 26 doesn't ship Corepack, so
install pnpm on its own (https://pnpm.io/installation):

```bash
git submodule update --init --depth 1 emulator-data
PUPPETEER_SKIP_DOWNLOAD=1 pnpm install --frozen-lockfile
pnpm run tsc
pnpm --filter @stag-org/unblocked-agent-mitm-socket run build
```

TypeScript compiles in place: each `.js` is written beside its `.ts`, and everything runs from there. The
last line downloads the MITM socket, or builds it with Go when there's no download for the version.
`pnpm run build` does all of this but always rebuilds the MITM socket from source, which needs Go 1.27
(uTLS `master` requires it).

## The scripts

All of them load Hero from this folder by default: `v26/package.json` is a private workspace package that
declares every package they load, so `pnpm install` links them into `v26/node_modules` (the install is
isolated, so the root `node_modules` doesn't have them). Pass another folder (any directory whose `node_modules`
contains Hero) as the argument to test an installed copy instead. Set `BROWSERS_DIR` if Chrome was installed
somewhere other than Ulixee's default cache.

| Script | What it checks |
|---|---|
| `which-engine.cjs` | Which Chrome Hero's default browser emulator will use (honours `ULX_DEFAULT_BROWSER_ID`). |
| `load-test.mjs` | Loads the published Hero workspaces listed in `v26/package.json`, checks the Hero, Core and Playground ESM entry points, and opens an in-memory SQLite database. The upstream `@ulixee` comparison keeps its original package list. Run with `--trace-deprecation`. |
| `e2e.cjs` | 10 checks: starts Hero; loads a local page through the MITM proxy (status, DOM text, `querySelectorAll`, `fetch()`, WebSocket echo, `getJsValue`); loads https://example.com and https://www.wikipedia.org; reads the session database. Prints the Chrome version, the emulated browser/OS and any Node warnings. Uses a temp `ULX_DATA_DIR` unless one is set. |
| `log-errors.cjs` | Lists Hero warnings and errors, recorded console warnings and errors, page exceptions and renderer crashes from a folder of session databases (`<ULX_DATA_DIR>/hero-sessions`). The smoke script sets `pageConsole: true` and `pageErrors: true` to record console messages and page exceptions. Other sessions may lack them. The report counts Chrome stderr lines. |
| `coherence.cjs` | Prints what a site can read about the emulated device from the page, an iframe, a worker and the request headers, side by side (the same collector as `plugins/default-browser-emulator/test/coherence.test.ts`, issue #19). With no url it serves a local page that asks for every client hint. Takes `--os <id\|all>`, `--selector`, `--raw` (unmodified Chrome, to compare), `--proxy <url>`, `--headers <echo url>`, `--all`, `--json` and `--root <dir>` instead of a positional folder. On sites with a strict Content-Security-Policy the iframe and worker can't be read and are listed under Errors. |

```bash
node v26/which-engine.cjs
node --trace-deprecation v26/load-test.mjs
ULX_DATA_DIR=/tmp/hero-e2e node v26/e2e.cjs
node v26/log-errors.cjs /tmp/hero-e2e/hero-sessions
node v26/coherence.cjs --os all                       # every operating system of the default Chrome
node v26/coherence.cjs --raw                          # the same page in unmodified Chrome
node v26/coherence.cjs https://example.com --os windows-11 --proxy http://user:pass@proxy:8080
```

### Ulixee's npm release (`npm-postinstall/`, removed)

`npm-postinstall/` was an example project that ran Ulixee's npm release (`2.0.0-alpha.34`, Sept 2025) on
Node 26 with Chrome 143, by patching its emulation data after every install. It was removed on 2026-12-15:
the fork doesn't install `@ulixee/*` packages (#128). The "npm `alpha.34`" rows below are from it.

## Results (2026-12-03, macOS on Apple silicon, Node 26.13.0)

| Run | Chrome | Presented to sites as | `e2e.cjs` |
|---|---|---|---|
| npm `alpha.34` + `better-sqlite3` override | 139.0.7258.155 | Chrome 139, macOS 14.1 | 10/10 |
| npm `alpha.34` + data patched by hand | 143.0.7499.193 | Chrome 143, macOS 15.1 | 10/10 |
| npm `alpha.34` + `npm-postinstall/` | 143.0.7499.193 | Chrome 143, macOS 26.1 | 10/10 |
| This branch's `build/` (`@ulixee` names) | 143.0.7499.193 | Chrome 143, macOS 12.1 | 10/10 |
| This branch's `build/` (`@stag-org` names, clean rebuild) | 143.0.7499.193 | Chrome 143, macOS 14.1 | 10/10 |
| `npm install @stag-org/hero-playground` from GitHub Packages | 143.0.7499.193 | Chrome 143, macOS 15.1 | 10/10 |

The emulated OS is picked at random per session. In every run the only Node warning was `DEP0194`, and the
only Hero log warnings were Chrome's own GPU messages on stderr. `load-test.mjs` loaded every package with no
deprecation warnings, under both names.

After the rename, on the rebuilt `build/`: lint passes, and six Jest files (`client` and `core` basics, `core`
resources, `execute-js`, browser detection, `BrowserProcess`) pass 60/60. In the first CI run with Node 26 only
(before the rename), all four Ubuntu jobs passed every suite except `dns.test.js` (below) and lint passed; the
Windows and macOS jobs were cancelled partway through when the repo moved to Stag-Org.

The full Jest suite on GitHub Actions (run [47161493026](https://github.com/ngault/hero/actions/runs/47161493026),
when the matrix still had Node 20, 22 and 26):

| Runner | Node 20 | Node 22 | Node 26 |
|---|---|---|---|
| Ubuntu 22.04, Chrome 143 | 644 passed, 1 failed | 644 passed, 1 failed | 644 passed, 1 failed |
| Ubuntu 22.04, Chrome 135 / 130 / 120 | 644 passed, 1 failed each | – | – |
| Windows | 643 passed, 1 failed | 643 passed, 1 failed | 643 passed, 1 failed |
| macOS | cancelled at the 30-minute job limit | cancelled | cancelled |

The one failure everywhere was `agent/mitm/test/dns.test.js` ("should cache and round robin results"): it looked
up `stateofscraping.org`, which no longer has DNS records. This branch now points that test at `ulixee.org` (which
the file's other tests already use) and accepts any domain with two or more addresses. Two other tests failed once
and passed when their jobs were re-run, so treat them as flaky: "should emulate in a shared worker"
(`detection.test.js`, Chrome 130 job) and "should override webrtc ip when mitm disabled" (`publicIp.test.js`,
Windows).

### Why the macOS job failed: GoogleUpdater replaced Hero's Chrome

The macOS jobs ran out of time on every Node version (in 28 minutes they got through 15 of the 88 test files). With
a 90-minute limit the job finished in 48 minutes but failed 214 of 657 tests, nearly all with
`Emulation.setLocaleOverride: Invalid locale name`. Upstream's macOS job has failed the same way since at least
May 2026.

The cause is Google's updater, not Hero or the runner:

1. A Google-branded Chrome registers itself with GoogleUpdater about 19 seconds after it starts
   (`chrome/browser/updater/scheduler.cc`). It registers under its bundle ID, `com.google.Chrome`, with its own app
   folder as the path to update. No command-line switch turns this off.
2. The Chrome that `@ulixee/chrome-143-0` downloads to `~/Library/Caches/ulixee/chrome/143.0.7499.193/` is Ulixee's
   repackaging of Google's build. Ulixee re-signed it with its own developer ID (team DY8K483XWV) but kept Google's
   bundle ID. Its `KSUpdateURL=https://localhost/...` used to keep the old Keystone updater away, but the current
   GoogleUpdater ignores it.
3. So Hero's Chrome takes over the system Chrome's update registration, and GoogleUpdater updates it **in place**.
   On the macos-26 runner, a few minutes into the run, the folder named `143.0.7499.193` started Chrome
   158.0.8127.108.
4. Chrome 158 parses the locale as a strict BCP 47 tag (Chromium changed this in August 2026), so it rejects the
   `en-US,en` that Hero sends by default (`defaultLocale` in every `as-chrome-*/config.json`). It still accepts
   `en-US` or `fr-CH`. Each new page then fails to start. Chrome 143 only checks that ICU can find a language, so a
   fresh runner, Linux and Windows all pass.

Run on its own, a fresh Chrome 143 on the runner accepted every locale. The failure only appeared after a test file
that kept a browser open for minutes (`agent/main/test/navigation.test.js`). With the probe branch's logging, the
failing pages reported `Chrome/158.0.8127.108` while Hero had launched the 143 binary.

**First CI fix** (commit 6d16c3e3, since replaced by the Hero fix below): the macOS job made Hero's Chrome folder
root-owned before the tests
(`sudo chown -R root:wheel ~/Library/Caches/ulixee/chrome`). Chrome doesn't register a root-owned app (it would ask
an admin to set up a system-wide updater instead), and the user-level updater can't write to it. In a test run of
`navigation.test.js` followed by `proxyLeak.test.js`, all 81 tests passed and the folder still held 143.0.7499.193.
The macOS job keeps its 90-minute limit; the other jobs keep 30.

The full matrix with that CI fix (run [47415248344](https://github.com/Stag-Org/hero/actions/runs/47415248344)) had no
locale errors anywhere:

| Job | First attempt | Re-run of failed jobs |
|---|---|---|
| macOS | 640 passed, 3 failed (16 min) | 642 passed, 1 failed (21 min) |
| Ubuntu 22.04, Chrome 143 | 644 passed, 1 failed | 644 passed, 1 failed |
| Ubuntu 22.04, Chrome 135 / 130 / 120 | 645 passed each | – |
| Windows | 644 passed | – |

The failures left look flaky; none came back on re-run:

- macOS: `Worker.test.js` (two tests, "Target closed") and `DomStateGenerator.test.js` ("extracts common asserts
  only from the given time range", which depends on timing) failed on the first attempt only.
- macOS: `navigation.test.js` "can wait for another page" (with and without MITM) hung until its 60-second
  timeout in every macOS run from 790aeb1 on. Cause: the test started listening for the popup
  (`page.popupInitializeFn`) only after the click's `interact()` resolved, but `Page.initialize()` checks for that
  listener once, so on the slower macOS runner the popup finished initializing first and was never reported. The
  test now listens before clicking (PR #8); the "should handle popups" test in the same file had the same race.
- Ubuntu, Chrome 143: three runs in a row each had one test fail with `read ECONNRESET`, a different test each time
  (`interact.test.js` in the human emulator, then two different tests in `agent/main/test/Pool.test.js`). Worth
  watching.

**This affects any Mac with Google Chrome installed, not just CI.** On the Mac used for this branch, GoogleUpdater's
registration for `com.google.chrome` (in `~/Library/Application Support/Google/GoogleUpdater/prefs.json`) pointed
at Hero's 143 folder after a Hero run. That means:

- the next update check can silently replace Hero's Chrome 143 with the current Chrome, which then fails the same
  way (and no longer matches the 143 emulation data);
- the real Chrome in `/Applications` may stop updating until it is opened again, which re-registers it.

### The Hero fix: Hero's Chrome gets its own bundle ID

Since commit a0184968, `Browser.launch()` calls `prepareMacChromeBundle()` (`agent/main/lib/MacChromeBundle.ts`)
before it starts Chrome. If the Chrome is in Hero's download folder (`~/Library/Caches/ulixee/chrome`, or
`BROWSERS_DIR`) and its bundle ID is `com.google.Chrome`, Hero:

1. changes `CFBundleIdentifier` in its `Info.plist` to `org.ulixee.chrome`;
2. re-signs the outer app ad hoc (`codesign --force --sign -`). macOS kills an app whose `Info.plist` no longer
   matches its signature, and only Ulixee could redo Ulixee's signature. The framework and helper apps inside keep
   Ulixee's signature. Ulixee signs without the hardened runtime, so the ad hoc app can still load them.

Chrome then registers with GoogleUpdater as `org.ulixee.chrome`. Google's update server answers that ID with
`error-unknownApplication`, so nothing replaces Hero's copy, and the real Chrome's registration is left alone. The
changes don't alter how Chrome behaves:

- Chrome takes its release channel from `KSProductID` and `KSChannelID`, not the bundle ID, so it still runs as
  stable.
- A branded Chrome reads macOS-managed policies from `com.google.Chrome` whatever its bundle ID, so policies still
  apply.

How the fix handles edge cases:

- **Parallel launches.** A lock folder next to the app (`Google Chrome.app.bundle-id-lock`) keeps them (for example
  jest workers) from starting the app between steps 1 and 2.
- **A swapped bundle.** If the app's major version isn't the one Hero expects, which is what an updater swap looks
  like, launch fails with `ChromeVersionMismatchError`. Its message says how to reinstall. Before, Hero launched the
  wrong Chrome without any warning.
- **Other Chromes.** Hero never changes a Chrome outside its download folder, such as one set with
  `CHROME_143_BIN`.
- **An app Hero can't change**, for example a root-owned one. Hero logs `MacChromeBundle.CouldNotChangeBundleId` and
  launches it anyway.

What the fix doesn't change:

- On a Mac without GoogleUpdater, Hero's Chrome still installs one from inside its own bundle in order to register,
  as it did before.
- A Mac where a Hero run already took over the real Chrome's registration stays that way until the real Chrome runs
  for about 20 seconds.

Results on the Mac used for this branch:

- The six test files used for the investigation all passed (149 tests, run in parallel) with no locale errors.
- Hero's cached Chrome 143 now has ID `org.ulixee.chrome` and a valid signature.
- GoogleUpdater lists it under that ID, and `com.google.chrome` still points at `/Applications/Google Chrome.app`.

The macOS CI job no longer has the root-ownership step. Instead it prints the updater registrations after the tests.
In the first run without that step (run [47950347248](https://github.com/Stag-Org/hero/actions/runs/47950347248)):

- **macOS:** 645 tests passed and 5 failed in 21 minutes, with no locale errors. The report showed Hero's Chrome as
  `org.ulixee.chrome`, registered with the runner's GoogleUpdater at 143.0.7499.193, its own path.
- **The 5 macOS failures:** four were the flaky ones listed above (`navigation.test.js` "can wait for another page",
  `DomStateGenerator.test.js` and two in `Worker.test.js`). The fifth was `core/test/events.test.js` "receives close
  event when closed", with the same `read ECONNRESET` seen on Ubuntu.
- **Ubuntu, Chrome 135:** Jest ran out of JavaScript heap (the 4 GB `--max-old-space-size`) 11 minutes into the
  tests. The bundle fix does nothing on Linux, and this job passed in the run before.
- **Ubuntu (Chrome 143, 130 and 120) and Windows:** passed.

Locally on macOS, `default-browser-emulator/test/polyfills.test.js` fails 5/5 (Chrome stops responding while the
DOM extractor walks `window`), with Chrome 139 too and on Node 24. It passes on GitHub's Linux and Windows runners.

Not tested: how well Chrome 143 avoids bot detection (DoubleAgent), and the data
workflows (they need the secrets, variables and server described above).
