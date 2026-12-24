# DoubleAgent evaluation: where it has fallen behind

**As of:** 16 December 2026, Stag-Org/hero at `645aee5`. **Updated:** 22 December 2026, with what the
catch-up work has changed since (see [Where things stand](#where-things-stand)).

DoubleAgent's set of checks stopped growing in October 2022 (`2.0.0-alpha.11`, the last release with new
features in [`research/double-agent/CHANGELOG.md`](https://github.com/Stag-Org/hero/blob/16af54659/double-agent/CHANGELOG.md), since removed). Since then it has fallen behind
in three ways:

1. **Chrome changed.** Chrome's TLS handshake changed at least five times, and DoubleAgent can no longer
   read most of the changes. Chrome also sends request types and headers DoubleAgent never exercises.
2. **Detectors changed.** Bot detectors moved to JA4 TLS fingerprints, HTTP/2 fingerprints,
   automation-protocol (CDP) probes, checks that values agree with each other, and statistics across
   requests and sessions. DoubleAgent never had most of these.
3. **Some checks it has are broken.** Several checks can never fail, never run, or fail at random even
   for real Chrome. Its reference data has gaps and its data pipeline has stopped.

The Stealth Score ([`research/stealth-score/`](../research/stealth-score/README.md)) hides most of this. It counts a
DoubleAgent check against Hero only when Hero does worse than plain Chrome on the same machine, so a
check that real Chrome fails too, or that nobody can fail, drops out silently.

The work to catch up is tracked in #143, with one issue per phase of the [plan](#catch-up-plan) below.
Effort figures in this document are estimates in working days, not measurements.

The findings below describe DoubleAgent on 16 December 2026. Each section ends with a **Status** note
saying what has changed since.

## Where things stand

On 22 December 2026, four of the five phases are done (#144, #146, #147, #148, all closed with #143).
Phase 1, the reference data (#145), is partly done.

- **Fixed checks:** HTTP/2 SETTINGS and window, TLS compared as a set with a shuffle check, named
  extensions, TCP checks that can fail, the `navigator.webdriver` value, and extra items flagged.
- **New checks:**
  - TLS read from the raw ClientHello, with JA4 and the new extensions' contents
  - the combined HTTP/2 fingerprint
  - current request types, client hints and cookie variants
  - workers and iframes
  - values that must agree with each other
  - fonts, voices, MediaCapabilities, WebCodecs and EME
  - a JA4T-style TCP fingerprint
  - WebRTC and IP location
  - a pool of sessions
  - HTTP/3 upgrades
- **Scoring:** a check DoubleAgent never ran no longer counts as a pass (#296).
- **Reference data:**
  - every Chrome 158 reference was collected again with the new pages
  - one real Mac (`@m4-pro`) joined the BrowserStack machines
  - probes can merge several machines per browser
  - the committed probes were regenerated on 18 December 2026
- **Hero leaks found by the new checks, all fixed:** request headers for newer request types (#258),
  103 Early Hints (#259), voices (#264), fonts (#265), `Sec-Fetch-User` (#268), media capabilities
  (#269), the heap limit (#270) and worker objects (#271).

Still open:

- **#145:** more real machines (a second Mac, and two Windows PCs).
- **#342:** the nightly data pipeline, still switched off (`DATA_PIPELINE_ENABLED` is not set).
- **#300 and #305:** found while re-collecting.
- **Not changed:**
  - numbers outside the value-agreement checks are still compared by digit count
  - the Stealth Score still skips the TCP plugin
  - scoring is still pass or fail

## Contents

- [Where things stand](#where-things-stand)
- [How DoubleAgent works](#how-doubleagent-works)
- [Coverage at a glance](#coverage-at-a-glance)
- [Broken or misleading checks](#broken-or-misleading-checks)
- [TLS handshake](#tls-handshake)
- [HTTP/2 and HTTP/3](#http2-and-http3)
- [Request headers, client hints and cookies](#request-headers-client-hints-and-cookies)
- [Page JavaScript](#page-javascript)
- [Network and over-time signals](#network-and-over-time-signals)
- [Reference data and pipeline](#reference-data-and-pipeline)
- [Code and tooling](#code-and-tooling)
- [Reliability fixes since the evaluation](#reliability-fixes-since-the-evaluation)
- [Catch-up plan](#catch-up-plan)
- [Sources](#sources)

## How DoubleAgent works

DoubleAgent has two halves, each made of plugins:

- **Collect** ([`research/double-agent/collect/plugins/`](../research/double-agent/collect/plugins)) serves test pages and
  records what a browser sends and exposes: the TLS ClientHello, HTTP/2 frames, request headers, cookies,
  the page's JavaScript objects, codecs, fonts, voices and a fingerprint.
- **Analyze** ([`research/double-agent/analyze/plugins/`](../research/double-agent/analyze/plugins)) turns each recorded
  profile into checks, and compares a tested browser's checks with the checks made from real browsers'
  profiles ("probes").

The real-browser profiles live in
[Stag-Org/browser-profile-data](https://github.com/Stag-Org/browser-profile-data). They are collected by
sending Chrome, Edge, Firefox and Safari on BrowserStack virtual machines through the collect pages, driven by Selenium ([`research/browser-profiler/`](../research/browser-profiler/README.md)). Since #145, Chrome on machines we control
is profiled the same way ([`research/browser-profiler/self-hosted`](../research/browser-profiler/self-hosted/README.md)), into
`<userAgentId>@<machine>` folders.

Scoring walks the probes made from the real browser with the same operating system and browser version
as the tested profile, and flags each probe the tested profile doesn't match
([`analyze/lib/Plugin.ts`](../research/double-agent/analyze/lib/Plugin.ts), `runProbes`). Each probe scores 0 or
100: the `DiffGradient` scorer and `PositiveMatcher` matcher are empty classes. Since #296, a plugin with no
data or no probes for a user agent scores `null` (incomplete) instead of a perfect score.

## Coverage at a glance

DoubleAgent is strongest at structural comparison of the page's JavaScript objects and at header order.
It is weakest where detectors have moved most since 2022. "DoubleAgent today" is the state on
16 December 2026; the last column is what has changed since.

"Vendored detectors" are the ones in [`research/stealth-score/public/`](../research/stealth-score/public/PROVENANCE.md):
CreepJS, rebrowser-bot-detector, BotD and Brotector.

| Signal family | DoubleAgent today | Other checks in Hero's kit | Catch-up need | Status, 22 December 2026 |
| --- | --- | --- | --- | --- |
| TLS ClientHello | Ciphers, extension ids, groups, signature algorithms, ALPN. The extension order check is noise since Chrome 110; three new extensions read as `UNKNOWN` | None | High | Done (#144, #146): raw ClientHello, JA4, extension set and shuffle check, named extensions and their contents |
| HTTP/2 connection | Opening frames and HEADERS priority (added for #47). SETTINGS are never compared | None | High | Done (#144, #146): SETTINGS as sent, WINDOW_UPDATE, pseudo-header order, combined (Akamai) fingerprint |
| HTTP/3 and QUIC | Nothing | None | Low: Hero always runs behind a proxy, and Chrome uses TCP through a proxy | Observed (#148): whether a client upgrades after `alt-svc: h3` |
| Request headers | Order, case and values for documents, assets, XHR, websockets and cookie pages | None | Medium: many request types missing | Done (#146): the newer request types, except Private Network Access preflights |
| Client hints | Collected, never analysed | None | Medium | Done (#146): analysed, including `sec-ch-ua-form-factors` |
| Page objects, main frame | Deep structural diff: keys, prototypes, function source, getters, setters | CreepJS (lies), BotD | Low: this is DoubleAgent's strength | Unchanged |
| Workers and iframes | Collection pages written but commented out | CreepJS (worker scope, iframe proxy) | High | Done (#147): three workers and three iframes, each against the reference's same scope |
| Values agreeing with each other | Numbers compared by digit count only | CreepJS, BotD | High | Done (#147) for screen, window, memory, heap, GPU, language, time zone and locale; other numbers still by digit count |
| Automation protocol (CDP) | Nothing | rebrowser-bot-detector, Brotector | Leave to the vendored detectors | Unchanged, by plan |
| Canvas, WebGL, audio, WebGPU | fingerprintjs2 hashes, used only to check the hash changes between sessions | CreepJS ("trash", "lies") | Medium | fingerprintjs2 replaced by DoubleAgent's own readings (#147); plausibility still left to CreepJS |
| Fonts, voices, codecs | Fonts and voices collected, not analysed. Codecs analysed | CreepJS | Low | Done (#147): fonts and voices analysed; MediaCapabilities, WebCodecs and EME added |
| TCP/IP | First SYN's TTL and window only. The check can never fail, and the Stealth Score skips the plugin | None | Low behind a proxy | Done (#148): option order, MSS, window scale and JA4T, IPv4 and IPv6; the Stealth Score still skips the plugin |
| IP, WebRTC, location agreement | Nothing | None | Medium | Done (#148): ICE candidates, and time zone and language against the IP's location |
| Behaviour and input | Nothing (planned upstream as plugins, never built) | Brotector (input coordinates, `isTrusted`) | Leave to #53 | Unchanged, by plan |
| Over time and across sessions | Two page loads, checking that the fingerprint hash changes | None | Medium | Done (#148): a pool run of 20 sessions (`doubleAgentPool`) |

## Broken or misleading checks

These checks exist but don't do what their names say. Each was read in the code and, where possible,
confirmed in the committed probes or in the Chrome 158 reference profiles.

**Status:** #144 fixed the HTTP/2, TLS, TCP, `navigator.webdriver` and extra-item problems below (one check per
SETTINGS value plus the WINDOW_UPDATE increment; the extension set, GREASE positions and a shuffle check across
three connections in place of the order checks; named extensions; TCP checks that fail on a mismatch; a value
check for `navigator.webdriver`; extra TLS extensions, headers and `window` properties flagged directly). Number checks and the worker and iframe pages were left for #147, which switched the worker and iframe pages
on and added value-agreement checks; other numbers are still compared by digit count (see
[below](#numbers-are-compared-by-digit-count)). Some new checks need reference profiles collected
after the fix (#145): the shuffle check and the SETTINGS frame as sent. #144 also fixed two faults in the TLS server
that this needed: OpenSSL's trace went through a non-blocking pipe that dropped part of a large ClientHello, and a
request sent over one of Chrome's spare connections waited forever for a ClientHello that had already gone by
(requests are now matched to their ClientHello by the client random).

### HTTP/2 SETTINGS are never compared

[`analyze/plugins/http2-session/lib/CheckGenerator.ts`](../research/double-agent/analyze/plugins/http2-session/lib/CheckGenerator.ts)
loops over `Object.entries(remoteSettings.data)` and makes a check for each number or boolean. But the
collect side ([`collect/servers/Http2Server.ts`](../research/double-agent/collect/servers/Http2Server.ts)) stores
`remoteSettings.data` as `{ settings, remoteWindowSize }`. `settings` is an object, so it is skipped.

The committed HTTP/2 probes (`research/double-agent/probe-data/probes/http2-session.json`) hold no SETTINGS probe
at all. Chrome 158 sends `headerTableSize` 65536, `enablePush` false, `initialWindowSize` 6291456 and
`maxHeaderListSize` 262144; a client sending anything else passes.

### The HTTP/2 connection window is always 65535

`remoteWindowSize` is read when the client's SETTINGS frame arrives, before Chrome's connection-level
WINDOW_UPDATE. In the Chrome 158 reference it is 65535 at SETTINGS and 15728640 at the first stream,
because Chrome adds 15663105. The check only ever sees 65535, so the increment is never compared.

### TLS extension order is random noise

The TLS analyser makes one `ArrayOrderIndexCheck` per extension, whose signature is the exact list of
extensions before and after it
([`analyze/lib/checks/ArrayOrderIndexCheck.ts`](../research/double-agent/analyze/lib/checks/ArrayOrderIndexCheck.ts)).
Chrome has shuffled its TLS extensions on every connection since Chrome 110 (February 2023). All 14 Chrome
143 and 158 reference ClientHellos in browser-profile-data have a different order, for example:

```text
windows-11--chrome-158-0  17613-51-18-45-13-16-27-35-10-65037-23-11-65281-51764-0-43-5
windows-10--chrome-158-0  35-51764-27-43-18-23-16-51-10-17613-65281-13-11-5-65037-0-45
mac-os-15--chrome-158-0   51764-65037-5-13-43-35-11-45-65281-27-16-18-17613-10-51-23-0
```

So real Chrome fails these checks almost every time. The Stealth Score drops them, because plain Chrome
fails them too, which means **whether Hero shuffles its extensions is never tested**. A client that always
sends the same order is easy to spot.

### Three current TLS extensions read as `UNKNOWN`

The extension names come from OpenSSL's trace output, with a fallback table in
[`tls-server/spec/extensions.json`](../research/double-agent/tls-server/spec/extensions.json) that predates them.
Chrome 158 sends three extensions that end up named `UNKNOWN`:

| Extension | Codepoint | Chrome since |
| --- | --- | --- |
| Encrypted Client Hello (GREASE) | 65037 (0xfe0d) | 117 |
| ALPS (application settings), new codepoint | 17613 (0x44cd) | 133 |
| trust_anchors | 51764 (0xca34) | 155 |

They share one name in the order checks, and their contents are never checked.

### The TCP check can never fail

[`analyze/lib/checks/ExpectedValueCheck.ts`](../research/double-agent/analyze/lib/checks/ExpectedValueCheck.ts)
returns a human score of 100 whatever it is given. The Stealth Score also skips the TCP plugin, because it
needs root and the native `pcap` module.

### `navigator.webdriver` is only checked for being a boolean

[`config/data/path-patterns/devtools-indicators.json`](../research/double-agent/config/data/path-patterns/devtools-indicators.json)
lists `window.navigator.webdriver` under `extraChanged`. `didAddAutomationChecks` in
[`analyze/plugins/browser-dom-environment/lib/CheckGenerator.ts`](../research/double-agent/analyze/plugins/browser-dom-environment/lib/CheckGenerator.ts)
turns every path on that list into a `TypeCheck` for `boolean`. So `navigator.webdriver === true` passes.
The code says so in a TODO: "include expected value in the devtools-indicators export so we know what to
check for".

### Numbers are compared by digit count

`addNumberChecks` in the same file compares a number's digit count (or decimal places), not its value.
Paths listed in
[`instance-variations.json`](../research/double-agent/config/data/path-patterns/instance-variations.json) (58 under
`changed`, including `navigator.hardwareConcurrency` and `navigator.deviceMemory`) are checked for type
only. So a 1440-pixel screen passes where the reference has 1920, and no value is ever checked against
another.

**Status:** #147 added checks that judge values against each other (see
[No check that values agree](#no-check-that-values-agree)), which cover the screen, window, memory and heap.
Every other number in the page's objects is still compared by digit count.

### Extra items aren't flagged directly

`runProbes` walks the probes made from the real browser and looks for a matching check in the tested
profile. Something the tested browser sends that the real browser never did has no probe, so it isn't
flagged. An extra TLS extension, header or JavaScript property only shows up indirectly, when it changes an
order check.

### Worker and iframe pages are switched off

[`collect/plugins/browser-dom-environment/index.ts`](../research/double-agent/collect/plugins/browser-dom-environment/index.ts)
registers routes for a dedicated worker, shared worker, service worker, same-origin iframe, sandboxed iframe
and cross-site iframe, but the pages that load them (lines 39 to 68) are commented out. The analyser also
reads only the main page's data (`extractDomEndpoints(profile.data.https)`). Only the main frame's objects are compared.

**Status:** fixed by #147 (see [Page JavaScript](#page-javascript)).

### Already fixed this month

Three DoubleAgent bugs found earlier in December 2026 are fixed on main: probe generation skipped
`.json.gz` profiles, so the DOM probes were empty; the TCP plugin crashed the server when `pcap` was
missing; and header-order groups were merged in arrival order (#70).

## TLS handshake

DoubleAgent checks the ClientHello's version, ciphers and their order, extension ids and their order,
supported groups, point formats, TLS versions, signature algorithms, ALPN, and whether GREASE is present
([`analyze/plugins/tls-clienthello/lib/CheckGenerator.ts`](../research/double-agent/analyze/plugins/tls-clienthello/lib/CheckGenerator.ts)).
It read the hello from the text Node's OpenSSL prints with `--trace-tls` (`tls-server/lib/parseHelloMessage.ts`,
removed by #146), so names depended on the OpenSSL version inside Node.

### What Chrome changed

| Change | Chrome since | What DoubleAgent does with it |
| --- | --- | --- |
| Extensions shuffled on every connection | 110 (Feb 2023) | Treats one random order per reference as the truth |
| ECH GREASE extension (65037) | 117 | Sees `UNKNOWN`; length and shape unchecked |
| Post-quantum key share: X25519Kyber768, then X25519MLKEM768 (a 1216-byte share) | 124, then 131 | Checks the group id only, not the key-share groups or their sizes |
| ALPS moved to codepoint 17613 | 133 | Sees `UNKNOWN`; the protocols inside are unchecked |
| trust_anchors extension (51764) and ML-DSA signature schemes | 155 | Extension seen as `UNKNOWN`; ML-DSA names come through only because Node 26's OpenSSL knows them |
| Certificate compression with brotli | before 2022 | Extension id checked, algorithm list not |

The Chrome version for each change comes from the comments and presets in Hero's own TLS emulation
([`agent/mitm-socket/go/emulate_tls.go`](../agent/mitm-socket/go/emulate_tls.go)) and from the Chrome 158
reference captures.

### What detectors use now

Detectors moved from JA3 to JA4 because of the shuffle: JA4 sorts the extension list, so it stays stable
for a given browser. Cloudflare has exposed JA4 and per-fingerprint statistics since August 2024
([Cloudflare blog](https://blog.cloudflare.com/ja4-signals/)), and AWS WAF added JA4 rules in March 2025
([AWS announcement](https://aws.amazon.com/about-aws/whats-new/2025/03/aws-waf-ja4-fingerprinting-aggregation-ja3-ja4-fingerprints-rate-based-rules)).

DoubleAgent computes neither JA3 nor JA4: both builders in
[`analyze/plugins/tls-clienthello/lib/`](../research/double-agent/analyze/plugins/tls-clienthello/lib) are
commented out.

**Status:** #146 (part 1) reads each connection's ClientHello bytes before TLS starts and parses them in
DoubleAgent ([`tls-server/lib/parseClientHello.ts`](../research/double-agent/tls-server/lib/parseClientHello.ts)), with
names from DoubleAgent's own tables, so OpenSSL's trace is no longer used. Profiles now carry the raw bytes (server
name blanked), JA4 ([`tls-server/lib/getJa4.ts`](../research/double-agent/tls-server/lib/getJa4.ts)), and checks of the
key shares, the ALPS protocols, the ECH extension's shape and payload size, certificate compression and the PSK
modes. Values are compared as numbers, so profiles collected from the trace still match. Because the TLS server
no longer has to line a trace up with its connections, it takes connections at any rate (it took one every
5 seconds).

### What catching up takes

- Capture the raw ClientHello bytes and parse them in DoubleAgent, instead of parsing OpenSSL's trace text.
- Compute JA4 and compare it with the reference. Compare extensions as a set, plus the positions Chrome
  keeps fixed (GREASE first and last).
- Open at least three TLS connections per session and fail a client whose extension order never changes.
- Check the contents of the new extensions: key-share groups and lengths, the ALPS protocol list, the ECH
  GREASE payload size, and the certificate compression algorithms.
- Name every extension and group that Chrome 158 sends.

Effort: about 5 days. This layer matters most for Hero, because no other detector in the kit sees it.

## HTTP/2 and HTTP/3

### HTTP/2

The frame tap added for #47 ([`collect/servers/Http2FrameTap.ts`](../research/double-agent/collect/servers/Http2FrameTap.ts))
records the opening frames and the HEADERS frame's priority. Still missing:

- the SETTINGS values (see [broken checks](#http2-settings-are-never-compared)) and their order on the wire,
  which Node's `remoteSettings` event doesn't preserve;
- the connection WINDOW_UPDATE increment;
- one combined fingerprint in the format commercial detectors log (often called the Akamai HTTP/2
  fingerprint: SETTINGS, WINDOW_UPDATE, PRIORITY frames and pseudo-header order).

The Chrome 158 references were collected before the frame tap existed, so they hold no opening-frame data
and need collecting again ([reference data](#reference-data-and-pipeline)).

**Status:** #144 added the SETTINGS frame as sent and the WINDOW_UPDATE increment. #146 (part 1) added the
pseudo-header order of the first request and the combined Akamai fingerprint (Chrome 158:
`1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p`).

Effort: about 2 days.

### HTTP/3

DoubleAgent serves HTTP/1.1 and HTTP/2 only. Per [the HTTP/3 decision](./decisions/http3.md), Chrome uses
TCP whenever a proxy is set, and Hero always runs behind one, so a proxied Hero and a proxied real Chrome
look the same here. An HTTP/3 check is only useful for traffic that leaves without a proxy: advertise
`alt-svc: h3` and record whether the client ever upgrades. Cloudflare's per-fingerprint `h2h3_ratio_1h`
signal measures this share. Effort: about 2 days, observation only.

**Status:** #148 added `http3-upgrade` plugins. The page advertises `alt-svc: h3` on the UDP probe port and
records whether a QUIC Initial arrives from the page's address. A proxied browser never tries, so for Hero
this reads as "not upgraded", as plain Chrome behind a proxy does.

## Request headers, client hints and cookies

Header order and values are DoubleAgent's second strength, but it exercises only the request types that
were common in 2020.

**Status:** #146 part 2 added the request types below (except Private Network Access preflights, which
Chrome replaced with its Local Network Access permission prompt, and which a public server can't trigger;
CORS preflights stay with `http-xhr`), a client-hints analyse plugin, the `sec-ch-ua-form-factors` hint and
the cookie variants. The missing `formFactors` came from the reference's age: those profiles were collected
before the page asked for `formFactors` (PR 82). Every Chrome 158 reference collected since returns
`["Desktop"]`. Run against the new references, these pages found two Hero leaks: request headers that
differ from Chrome's for newer request types (#258), and ignored `103 Early Hints` (#259).

### Request types not exercised

Each is a header combination a detector can compare with real Chrome:

- favicon requests ([`research/double-agent/TODO.md`](../research/double-agent/TODO.md) notes headless Chrome requests them
  differently)
- worker and service-worker script fetches, and requests made from inside workers
- `fetch` with `keepalive`, `navigator.sendBeacon` and `EventSource`
- `preload`, `modulepreload` and `prefetch` links, and speculation-rules prefetch and prerender
  (`Sec-Purpose`)
- reloads and back/forward navigations (`cache-control`), form GETs and downloads
- CORS preflights beyond the basic ones, and Private Network Access preflights
- compression dictionaries (`Available-Dictionary`) and `103 Early Hints`

### Client hints

The `http-ua-hints` collect plugin
([`collect/plugins/http-ua-hints/`](../research/double-agent/collect/plugins/http-ua-hints)) records the hint headers
and the values from `navigator.userAgentData.getHighEntropyValues`, but there is no analyse plugin for it.
Nothing checks that the hint headers agree with the user agent, with each other, or with the JavaScript
values.

Two smaller points:

- The `Accept-CH` list the plugin sends doesn't ask for `sec-ch-ua-form-factors`.
- The Chrome 158 reference returned no `formFactors` value, although the page asked for it. The cause is
  not known yet.

### Cookies

The cookie tests ([`collect/plugins/http-basic-cookies/`](../research/double-agent/collect/plugins/http-basic-cookies))
cover `SameSite` and `Secure` variants. They don't cover partitioned cookies (CHIPS), the `__Host-` and
`__Secure-` prefixes, or third-party cookie behaviour.

Effort for request types, client hints and cookies: about 5 days.

## Page JavaScript

DoubleAgent's deep diff of the main frame's objects is worth keeping: it is what found the leaks fixed in
#70 to #73. Around it, four gaps have opened.

### Workers and iframes are switched off

See [broken checks](#worker-and-iframe-pages-are-switched-off). CreepJS reads the worker scope
(`getBestWorkerScope`) and compares it with the window, and flags iframe proxies (`hasIframeProxy`).
Hero's child-frame leak (#38) is caught by the Stealth Score's own leak probes, not by DoubleAgent.

Effort to switch the pages on, teach the analyser to read them, and fix what breaks: about 3 days.

**Status:** #147 (PR 266) switched on all six pages, over https, each saving its own file: a dedicated,
shared and service worker, and a same-origin, sandboxed and cross-domain sandboxed iframe. The analyser
checks each scope against the same scope in the references, and checks that a scope's user agent,
platform, cores, memory and languages match the window's. The worker references found a Hero leak, now
fixed: workers showed the Linux host's objects under a macOS profile (#271). On a macOS host, workers
still get no worker polyfill (#305).

### No check that values agree

DoubleAgent compares numbers by digit count and skips those that vary between machines. Current detectors
judge values against each other instead:

- CreepJS (`getHeadless`, `getBestWorkerScope`) compares window and worker for user agent, platform,
  cores, memory, time zone and GPU; estimates the platform from features; and flags a SwiftShader GPU, a
  screen with no taskbar, and a window the size of the screen.
- BotD checks that languages, plugins, MIME types, window size and WebGL agree.

A DoubleAgent version would check, for the profile the browser claims:

- screen against window and available screen;
- cores and memory against the JavaScript heap limit;
- GPU vendor and renderer against the operating system;
- voices and fonts against the operating system;
- the `Intl` time zone and locale against the claimed ones.

Effort: about 5 days.

**Status:** #147 (PR 266) added these checks, each true on a real browser and compared with the
reference:

- screen against available screen, the window within the screen, and a browser toolbar (headless Chrome
  has none)
- `deviceMemory` a power of two, and a JavaScript heap limit a real browser has
- the WebGL renderer against the operating system (Metal on macOS, Direct3D on Windows, never
  SwiftShader), and the vendor against the renderer
- the first of `navigator.languages` against `navigator.language`, Intl's time zone against the offset,
  and its locale against the language

Fonts and voices are now analysed: each must be one the reference has, and the reference's must be there
(#238). BrowserStack's Windows machines report an outer window size of 0, so their references don't make
the window checks (PR 272). The new checks found Hero leaks, all fixed since: every voice in the
language marked as the default (#264), the host's fonts (#265), and Linux Chrome's heap limit (#270).

### Stale headless and DevTools markers

The marker lists in
[`config/data/path-patterns/`](../research/double-agent/config/data/path-patterns) name APIs Chrome removed years
ago: `HTMLLinkElement.prototype.import`, `Element.prototype.createShadowRoot`,
`Document.prototype.registerElement` and `getDestinationInsertionPoints`. CreepJS's current headless list
instead looks for a missing Content Index, Contacts Manager, `downlinkMax` or Web Share, a disabled PDF
viewer, and a known default background colour.

The `research/browser-profiler/dom-bridger` tool already builds these lists from a headed-against-headless diff.
Running it again on Chrome 158 takes about 2 days.

**Status:** #147 (PR 272) diffed Chrome 158 on a real Mac, headed against headless and DevTools on
against off (browser-profile-data `profiled-doms/local/mac-os-26--chrome-158-0--*`). Neither mode adds or
removes an object in Chrome 158; headless changes only values, which Hero emulates. The lists were
regenerated from that diff.

### Fingerprint surfaces

The `browser-fingerprints` plugin runs fingerprintjs2 2.1.4 (last released in 2020) and only checks that its
hash changes between sessions. Nothing checks that the canvas, WebGL, audio or WebGPU output is plausible
for the claimed device, or that it isn't noised; CreepJS's "trash" and "lies" sections do.

Codec checks use `canPlayType`, `MediaRecorder` and WebRTC capabilities only. They don't use
`navigator.mediaCapabilities`, WebCodecs or EME (Widevine), which differ between real and headless Chrome.

CreepJS covers most of this already, so DoubleAgent needs only the codec additions. Effort: about 2 days.

**Status:** #147 (PR 266) removed fingerprintjs2. The fingerprint page reads the same canvas, WebGL and
audio values itself and hashes them with SHA-256. The codecs page now also asks MediaCapabilities
(decoding, and WebRTC encoding), WebCodecs `isConfigSupported` for video and audio decoders and encoders,
and EME (`requestMediaKeySystemAccess`). Hero's media answers came from the Linux host; they now come from
the emulated machine (#269). Checking that canvas, WebGL and audio output is plausible is still left to
CreepJS.

### Automation protocol (CDP)

DoubleAgent has no checks for the traces a driver leaves: side effects of `Runtime.enable`, `sourceURL`
script names, main-world execution, init scripts, and input events with impossible coordinates.
rebrowser-bot-detector (`runtimeEnableLeak`, `sourceUrlLeak`, `mainWorldExecution`, `pwInitScripts`,
`exposeFunctionLeak`) and Brotector (`Input.cordinatesLeak`, `Input.untrusted`) cover them. The vendored
rebrowser copy is from October 2026; Brotector's upstream has not changed since December 2024.

This family changes quickly: V8 closed one console-serialisation signal in May 2025, and others are
reported still working. Recommendation: leave it to the vendored detectors and refresh them more often,
rather than rebuild it in DoubleAgent.

## Network and over-time signals

DoubleAgent judges one browser session at a time, from one machine, so it can't see signals that span
connections, sessions or IP addresses. Commercial detectors lean on these most.

### TCP

The TCP plugin records the first SYN's TTL (rounded up to a power of two) and window size, over IPv4 only,
and its check can never fail. A current TCP fingerprint (JA4T) also uses the option order, MSS and window
scale.

Behind a proxy a site sees the proxy's TCP stack, not Hero's, so this matters only for traffic that leaves
Hero's host directly. There, Hero on Linux shows TTL 64 while claiming Windows (real Windows: 128), and
Hero's TCP emulation is off by default.

Effort: about 2 days, keeping `pcap`.

**Status:** #148 (PR 273) reads each client's SYN with `tcpdump`, which works on Node 26, over IPv4 and
IPv6, and falls back to `pcap` when `tcpdump` is missing. It records the TTL, window, option order, MSS,
window scale and a JA4T string. SYNs that ask for ECN are read too (PR 278). Since #296 the checks come
from a table of defaults plus the reference values. The Stealth Score still skips the TCP plugin
(`skippedPluginIds` in [`research/stealth-score/lib/doubleAgent.ts`](../research/stealth-score/lib/doubleAgent.ts)),
because capturing SYNs needs root.

### IP and location agreement

Nothing. A detector compares the IP's network (data centre or residential), the WebRTC ICE candidates, and
the time zone and languages with the IP's location. DoubleAgent records WebRTC codec capabilities but never
gathers ICE candidates, so it can't see a public address that differs from the proxy's. Hero can now take
languages and time zone from the exit IP (#48); DoubleAgent can't confirm they match.

Effort: about 3 days, using a GeoIP database.

**Status:** #148 (PR 273) added two plugins:

- `browser-webrtc`: the page gathers ICE candidates from DoubleAgent's own STUN server (UDP 3478). The
  server saves only comparisons, never addresses: the kinds of host address (Chrome shows `.local`
  names), and whether the public address matches the connection's.
- `ip-location`: the time zone must be the IP's (or share its offset), and the first language one of the
  country's. It uses DB-IP's free city database, so no licence key is needed. That database has no time
  zone, so the time zone is checked against the longitude's solar time, within 3.5 hours.

### Across requests and sessions

The only over-time check loads the fingerprint page twice and expects the hash to change. Cloudflare's
JA4 signals are statistics per fingerprint over an hour of global traffic: the share of browser user
agents, cache hits, HTTP/2 against HTTP/3, and request volume.

DoubleAgent can't reproduce population statistics, but it can check what a pool of Hero sessions looks
like from outside: whether fingerprints repeat, whether TLS and HTTP/2 stay consistent with the claimed
browser, and how fast pages are requested. An `http-browsing-speed` plugin was planned upstream and never
built.

Effort: about 3 days.

**Status:** #148 (PR 273) made over-time sessions load the TLS and HTTP/2 pages too, with a configurable
number of sessions, each saving when its pages were requested (paths only). The Stealth Score suite
`doubleAgentPool` runs 20 Hero sessions and checks whether fingerprints repeat and whether TLS and HTTP/2
stay consistent with the claimed browser.

### Behaviour

No mouse, keyboard or scroll checks: `user-interaction` and `user-mouse` were planned upstream and never
built. Brotector checks input coordinates and `isTrusted`. Human-like input is tracked in #53, which is the
better home for a behaviour test.

## Reference data and pipeline

DoubleAgent is only as current as the real-browser profiles it compares with. Those are thin, made on
virtual machines, and no longer refreshed automatically. Figures are from Stag-Org/browser-profile-data at
its 13 December 2026 commit.

| Data | State | Why it matters |
| --- | --- | --- |
| Chrome versions | 58 to 143, then 158; nothing for 144 to 157 | A Hero profile for those versions has no reference |
| Other browsers | Edge to 143, Firefox to 148, Safari to 18.1 | Fine while Hero emulates Chrome only |
| Operating systems for Chrome 158 | macOS 13, 14, 15, 26, 27; Windows 10, 11 | No Linux, Android, iOS or ChromeOS |
| Profiles per operating system and version | One | No measure of normal variety between real machines; the "User Variety" item in [`ROADMAP-DoubleAgent.md`](https://github.com/Stag-Org/hero/blob/16af54659/ROADMAP-DoubleAgent.md) (from before the fork, since removed) was never done |
| Where they come from | BrowserStack virtual machines driven by Selenium | The Windows references report the software GPU "Microsoft Basic Render Driver", every screen is 1024 × 768, and Windows cipher order puts ChaCha20 first (the VMs lack AES-NI). A real Windows PC looks different |
| Chrome 158 HTTP/2 data | Collected before the frame tap (#47) | No opening-frame or HEADERS-frame data to compare with |
| Committed probes ([`research/double-agent/probe-data`](https://github.com/Stag-Org/double-agent-probes)) | Last updated 9 September 2025, for Chrome 138 and 139; DOM probes empty; HTTP/2 flags from before #47 | The Stealth Score regenerates probes on each run, so it is unaffected; anyone running DoubleAgent on its own gets stale probes |
| [`double-agent-stacks`](../research/double-agent-stacks/README.md) test list | Pinned to Chrome 142 and 143 (`data/*/userAgentConfig.json`) | Same |

The scheduled `double-agent-probes` and `new-profiles` workflows failed every night until at least
10 December 2026, at the checkout step, because the token secret they use (`secrets.PAT`) is empty in this
repository. They now skip, because the `DATA_PIPELINE_ENABLED` variable is not `true`. Profiles have been
collected by hand since.

**Status** (#145, still open):

- **Chrome 158, collected again:**
  - TLS and HTTP/2 with the frame tap (18 December 2026)
  - every plugin with the new pages from #146 to #148 (20 December 2026)
  - the request headers again after a Chrome-side change, `same-site` with no `Sec-Fetch-User`
    (22 December 2026)
- **Real hardware:** one real Mac, `mac-os-26--chrome-158-0@m4-pro` (macOS 26.5.1, Apple M4 Pro).
  Probe generation now merges several machines per user agent. A value from any machine passes, and a
  probe only some machines made is optional (PR 158).
- **Committed probes:** regenerated on 18 December 2026.
- **Test list:** [`double-agent-stacks`](../research/double-agent-stacks/README.md) lists Chrome 158 and 143.
- **The `PAT` checkout:** replaced by two named tokens. The Profiles workflow's push to `hero` now uses
  the data push token (#315).
- **Left:**
  - a second real Mac and two real Windows PCs (the Windows references are still BrowserStack VMs)
  - Chrome 160 when it ships
  - the nightly pipeline, which stays switched off (#342)

### What catching up takes

- Collect Chrome 158 again with the frame tap, then Chrome 160 when BrowserStack has it.
- Add real-hardware references for Windows and macOS with
  [`research/browser-profiler/self-hosted`](../research/browser-profiler/self-hosted/README.md), at least two machines per
  operating system, so the GPU, screen and cipher order are real.
- Fix or drop the `PAT` checkout, then decide whether the nightly pipeline should run again (it uses
  BrowserStack minutes).
- Regenerate `probe-data` and the stacks test list from the new profiles.

Effort: about 5 days of work, plus machine or BrowserStack time.

## Code and tooling

The code builds and runs on Node 26 after this month's fixes, but several parts date from 2020 and will get
in the way of the work above.

| Part | State | Fix |
| --- | --- | --- |
| `fingerprintjs2` 2.1.4 | Last released 2020; replaced upstream by `@fingerprintjs/fingerprintjs` | Done (#147): removed; the page reads the values itself |
| `pcap` 3.1.0 (TCP plugin) | Native module; per [`research/double-agent/server/README.md`](../research/double-agent/server/README.md) it doesn't compile on Node 26, while the Stealth Score runs Node 26 | Done (#148): `tcpdump`, with `pcap` as a fallback |
| TLS parsing | Reads OpenSSL's `--trace-tls` text; names change with Node's OpenSSL | Done (#146): the raw ClientHello is parsed in DoubleAgent |
| Scoring | `DiffGradient` and `PositiveMatcher` are empty classes; each probe scores 0 or 100 | Fine for the Stealth Score, which counts pass or fail. Since #296 an unchecked plugin scores `null`, not 100 |
| Workspace names | Now `@stag-org/double-agent-stacks` and `@stag-org/unblocked-browser-profiler` | Done (renamed with the other private workspace packages) |
| Planned plugins | 11 folders in `analyze/plugins-in-future` and 2 in `analyze/plugins-in-progress`; all but two hold only a README or `package.json` | Still to do: the folders are unchanged, though `browser-fonts` is now a real plugin in `analyze/plugins` |

## Reliability fixes since the evaluation

The December 2026 code review found DoubleAgent faults that made results look better than they were, or
made runs fail without saying so. All are fixed on main:

- **Scoring:** a plugin with no data or no probes for a user agent scores `null` instead of 100. Two
  probes never share an id, and paths that automation removes are skipped rather than checked (#296).
- **Probe generation:** it writes into a copy and fails on errors, instead of deleting the current
  probes first and swallowing errors (#216). Building probes from the worker and iframe references no
  longer overflows the stack (PR 272).
- **The assignment runner:** it exits with an error when an assignment fails (#222).
- **The collect servers:**
  - the controller requires a token, and session ids are random
  - what they keep per connection and per request is bounded, including at most 64 KB of a ClientHello
    and 5,000 requests a session, recorded without bodies
  - a request error is answered instead of stopping the server
  - plugin ports are handed out free

## Catch-up plan

Run the phases in order: each makes the next one's results trustworthy. Every phase ends with a by-hand
Stealth Score run on the default Chrome and an updated
[`research/stealth-score/baseline.json`](../research/stealth-score/baseline.json), so new failures in Hero become issues
rather than noise.

| Phase (issue) | Work | Effort | What it unlocks | Status |
| --- | --- | --- | --- | --- |
| 0. Fix broken checks (#144) | HTTP/2 SETTINGS and window; TLS order compared as a set, plus a shuffle check; names for the new extensions; a TCP check that can fail; the `navigator.webdriver` value; extra items flagged | 3 days | Checks Hero already "passes" start meaning something | Done (closed 17 December 2026) |
| 1. Refresh reference data (#145) | Collect Chrome 158 again with the frame tap; real-hardware Windows and macOS references; fix the `PAT` checkout; regenerate probes and the stacks list | 5 days, plus machine time | A real baseline, including GPU and screen | Partly done: Chrome 158 collected again, one real Mac, merged probes; more real machines still to come |
| 2. TLS and HTTP (#146) | Raw ClientHello parser, JA4 and new extension contents (5 days); combined HTTP/2 fingerprint (2 days); new request types, client-hints analyser and cookie variants (5 days) | 12 days | The layers no other detector in the kit sees | Done (closed 20 December 2026) |
| 3. Page JavaScript (#147) | Worker and iframe pages on (3 days); value-agreement checks (5 days); headless and DevTools markers regenerated (2 days); MediaCapabilities, WebCodecs and EME (2 days) | 12 days | Coherence checks judged against real profiles | Done (closed 20 December 2026) |
| 4. Network and over time (#148) | JA4T-style TCP (2 days); WebRTC, IP and location agreement (3 days); consistency across sessions (3 days); HTTP/3 upgrade observation (2 days) | 10 days | Checks of what a pool of Hero sessions looks like from outside | Done (closed 20 December 2026); IP location uses DB-IP's free database, so no licence key was needed |
| Not planned | CDP and automation-protocol probes, lie detection, behaviour | none | Left to rebrowser-bot-detector, CreepJS and Brotector (refresh them each quarter) and to #53 | Unchanged |

Phases 0 to 3 come to about 32 working days; phase 4 adds about 10.

Needed from the repository owner: real machines for the rest of phase 1. Phase 4 needed no GeoIP licence
key after all.

## Sources

Code and data read for this evaluation:

- `research/double-agent/` collect and analyse plugins, `tls-server/`, `config/data/path-patterns/`, `TODO.md`,
  `CHANGELOG.md` (removed since; see the link above)
- the `research/double-agent/probe-data` submodule at `1e4e7f2` (9 September 2025)
- Stag-Org/browser-profile-data at its 13 December 2026 commit: Chrome 143 and 158 TLS, HTTP/2, TCP,
  client-hints and fingerprint profiles
- the vendored detectors in `research/stealth-score/public/`: CreepJS (`getHeadless`, `getBestWorkerScope`, lies),
  rebrowser-bot-detector, BotD and Brotector
- `agent/mitm-socket/go/emulate_tls.go`, for Chrome's TLS changes by version
- GitHub Actions run history for the `double-agent-probes`, `new-profiles` and `profile-doms` workflows

Web pages:

- [Cloudflare: JA4 fingerprints and inter-request signals](https://blog.cloudflare.com/ja4-signals/)
  (12 August 2024)
- [AWS WAF adds JA4 fingerprinting](https://aws.amazon.com/about-aws/whats-new/2025/03/aws-waf-ja4-fingerprinting-aggregation-ja3-ja4-fingerprints-rate-based-rules)
  (6 March 2025)
