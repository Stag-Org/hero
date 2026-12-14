# Proxies in Hero

Every request Chrome makes in a Hero session goes through Hero's own proxy, which runs inside Core. That proxy sets the TLS handshake, the HTTP/2 settings and the header order that websites see. An **upstream proxy** is an optional next hop after it. The upstream proxy changes only one thing: the IP address the website sees, and with it where the visitor appears to be and what kind of network they appear to be on.

This page covers the four ways to set that up, what a website can tell in each one, and how to choose.

## The four configurations

```mermaid
flowchart TB
  subgraph C1["1. No upstream proxy (the default)"]
    direction LR
    c1chrome[Chrome] --> c1mitm["Hero proxy<br/>TLS, HTTP/2, headers"] -->|"the host's own IP<br/>on AWS: a datacenter IP"| c1site[(Website)]
  end

  subgraph C2["2. One upstream proxy: upstreamProxyUrl"]
    direction LR
    c2chrome[Chrome] --> c2mitm["Hero proxy<br/>TLS, HTTP/2, headers"] -->|"HTTP CONNECT<br/>or SOCKS5"| c2proxy["Upstream proxy"] -->|"the proxy's IP<br/>fixed for the session"| c2site[(Website)]
  end

  subgraph C3["3. Provider gateway: one url, many exits"]
    direction LR
    c3chrome[Chrome] --> c3mitm["Hero proxy<br/>TLS, HTTP/2, headers"] -->|"username carries<br/>country + session id"| c3gateway["Provider gateway"] --> c3exit["Exit device<br/>home or phone"] -->|"an exit IP chosen by the provider<br/>sticky per session id"| c3site[(Website)]
  end

  subgraph C4["4. ProxyPool: Hero picks a proxy for each session"]
    direction LR
    c4pool[["ProxyPool in your script<br/>picks, caps, rests"]] -.->|"leases a url<br/>for each new session"| c4mitm
    c4chrome[Chrome] --> c4mitm["Hero proxy<br/>TLS, HTTP/2, headers"] --> c4proxies["Proxy A, proxy B<br/>or a gateway"] -->|"the leased proxy's IP<br/>fixed for the session"| c4site[(Website)]
    c4mitm -.->|"proxy failures and<br/>exit check results"| c4pool
  end

  C1 ~~~ C2 ~~~ C3 ~~~ C4
```

In every configuration:

- The TLS handshake, HTTP/2 settings and headers come from Hero's proxy. An upstream proxy tunnels the encrypted connection (HTTP `CONNECT` or SOCKS5) and can't change them.
- A session keeps its exit for life. Changing the IP under live cookies is a strong signal to a website, so "rotation" in Hero means each **new session** can get a different proxy.
- With an upstream proxy, DNS is resolved by the proxy, unless you set `upstreamProxyUseSystemDns`.

### What a website sees

| | 1. No upstream proxy | 2. One upstream proxy | 3. Provider gateway | 4. ProxyPool |
|---|---|---|---|---|
| IP address | The host's. On AWS, an Amazon datacenter IP | The proxy's | One of the provider's exit IPs | The leased proxy's |
| Network type | Datacenter | Whatever the proxy is: datacenter, ISP, residential or mobile | Usually residential or mobile | Per proxy, checked with `verifyExit` |
| Changes between sessions | Never | Only if you change the url | When the session id changes | Every new session can get another proxy |
| Changes during a session | Never | Never | Only if you don't make the session sticky (don't do that) | Never |
| TLS and HTTP/2 fingerprint | Hero's | Hero's | Hero's | Hero's |
| Timezone | From the IP, when a GeoIP database is set ([#21](https://github.com/Stag-Org/hero/issues/21)) | Same | Same | Same |
| Dead proxy handling | Not needed | Your script | Your script | The pool rests it and moves on |

## Kinds of upstream proxy

| Kind | Where the exit IP is | Cost | How it looks to a website |
|---|---|---|---|
| Datacenter | A server at a hosting or cloud provider (AWS, OVH, Hetzner and so on) | Lowest | Easy to spot: the IP's network belongs to a hosting company |
| ISP (static residential) | A server in a datacenter, on addresses registered to a consumer ISP | Medium | Looks like a home connection by owner, but the same IP stays busy around the clock |
| Residential | A real home device whose owner runs the provider's software | High, billed per GB | Looks like a household. Reputation depends on how other customers used the same IP |
| Mobile | A phone or modem on a mobile carrier | Highest | Carriers share each IP among many real phones (carrier-grade NAT), so sites hesitate to block it |

Hero runs on AWS, so without an upstream proxy every website sees an Amazon IP, which bot defenses treat as datacenter traffic.

## How websites spot proxies

| Signal | What the site checks | What Hero does about it |
|---|---|---|
| IP reputation and network | Commercial databases classify an IP's network (hosting, ISP, mobile) and flag known proxy IPs, residential ones included | Pick the right kind of proxy. With `verifyExit`, the pool rests a proxy sold as residential, mobile or ISP that exits from a hosting network |
| Location mismatch | The browser's timezone, languages, geolocation and WebRTC addresses against the IP's location | Timezone from the exit IP ([#21](https://github.com/Stag-Org/hero/issues/21)); languages and geolocation from the exit IP with `localeFromIp` and `geolocationFromIp` ([#48](https://github.com/Stag-Org/hero/issues/48)); `upstreamProxyIpMask` masks WebRTC. With `verifyExit`, the pool checks the exit country against the proxy's `country` tag |
| TCP/IP stack | The first packet of a connection reveals the operating system that sent it. Behind a proxy, that is the proxy's exit machine, not Hero's. A Linux exit under a Windows user agent doesn't match | Nothing yet. Prefer exits whose OS matches the emulated one. A check through DoubleAgent's `tcp` plugin is possible follow-up work |
| Latency | The round trip at the TCP layer (to the exit) is much shorter than the round trip at the page layer (through the tunnel to Hero) | Nothing can hide this fully. Keep Hero and the exits close together |
| Volume per IP | Too many sessions or requests from one IP | `maxSessionsPerProxy` in the pool |
| IP change under cookies | The same cookies arriving from a new IP mid-session | A session never changes its proxy |
| DNS | Lookups from a resolver far from the IP | The proxy resolves names by default |

## 1. No upstream proxy

The default. Nothing to configure. Use it for sites that don't care where traffic comes from, and for development.

## 2. One upstream proxy

```js
const hero = new Hero({
  upstreamProxyUrl: 'http://username:password@proxy.example.com:8000',
  // optional: hide the host's IP from WebRTC
  upstreamProxyIpMask: { ipLookupService: 'api.ipify.org' },
});
```

- Schemes: `http`, `https`, `socks5` and `socks5h`. Put credentials in the url.
- A proxy that can't be reached, refuses the connection, or refuses the request (for example `407 Proxy Authentication Required`) fails the navigation with an error whose `code` is `ERR_UPSTREAM_PROXY_CONNECT`. Http proxies that answered also give `proxyStatusCode`. Use the code, not the message, to tell a failing proxy from a failing website.

```js
try {
  await hero.goto(url);
} catch (error) {
  if (error.code === 'ERR_UPSTREAM_PROXY_CONNECT') {
    // the proxy failed, not the website: close this session and start one with another proxy
  }
}
```

## 3. Provider gateways

Residential and mobile providers usually sell one gateway address. By default the gateway picks a new exit IP **for every request**. That breaks a browser session: the first request, the exit IP lookup and every later page would each come from a different place. With Hero, always ask for a **sticky session**. Providers take the session id and the country in the proxy username, for example:

- Oxylabs: `customer-USER-cc-DE-sessid-abc123-sesstime-30` ([docs](https://developers.oxylabs.io/products/proxies/residential-proxies/session-control)). A session keeps its IP for 10 minutes by default and up to 24 hours with `sesstime`.
- Bright Data: `brd-customer-ID-zone-ZONE-country-de-session-abc123` ([docs](https://docs.brightdata.com/proxy-networks/config-options)).

Make a new session id for each Hero session, and reuse one only when the same identity (an account, for example) should keep its IP. A ProxyPool gateway entry does this for you (below).

## 4. ProxyPool

`ProxyPool` hands out proxies, one per session, and rests the ones that fail. It is exported by the client package.

```js
const { default: Hero, ProxyPool } = require('@stag-org/hero');

const pool = new ProxyPool({
  proxies: [
    { url: 'http://user:pass@dc-1.example.com:8000', tags: { country: 'US', kind: 'datacenter' } },
    { url: 'socks5://user:pass@dc-2.example.com:1080', tags: { country: 'US', kind: 'datacenter' } },
    {
      // a gateway: {session} becomes a new id for each session
      url: 'http://customer-me-cc-DE-sessid-{session}-sesstime-30:pass@pr.oxylabs.io:7777',
      name: 'oxylabs-de',
      tags: { country: 'DE', kind: 'residential' },
      maxSessions: 20,
    },
  ],
  maxSessionsPerProxy: 4,
  verifyExit: true,
});

const hero = new Hero({ upstreamProxyUrl: pool });
// or choose by tags, and keep one account on one proxy:
const hero2 = new Hero({
  upstreamProxyUrl: { pool, tags: { country: 'DE' }, stickyKey: 'account-42' },
});
```

### The lifecycle of a session

```mermaid
sequenceDiagram
  participant Script as Your script
  participant Pool as ProxyPool
  participant Hero as Hero (client)
  participant Core as Hero Core
  participant Site as Website

  Script->>Hero: new Hero({ upstreamProxyUrl: pool })
  Hero->>Pool: acquire({ tags, stickyKey })
  Pool-->>Hero: lease (url, name, exitCheck when due)
  Hero->>Core: create session with the leased url
  Core->>Core: exit check (country, network), when asked
  alt proxy dead or exit wrong
    Core-->>Hero: ERR_UPSTREAM_PROXY_CONNECT or ERR_UPSTREAM_PROXY_EXIT
    Hero->>Pool: report proxy-error or exit-mismatch, release
  else session opens
    Script->>Hero: goto, interact...
    Hero->>Core: commands
    Core->>Site: requests through the leased proxy
    opt the proxy fails mid-session
      Hero->>Pool: report proxy-error (once per session)
    end
    opt the site blocks you
      Script->>Hero: (await hero.upstreamProxyLease).report('blocked')
    end
    Script->>Hero: close()
    Hero->>Pool: report ok (if nothing else was reported), release
  end
```

### Options

| Option | Default | What it does |
|---|---|---|
| `proxies` | required | Urls, or entries `{ url, name?, tags?, weight?, maxSessions? }` |
| `strategy` | `'round-robin'` | `'round-robin'`, `'random'` (by `weight`), `'least-recently-used'`, or a function `(candidates, request) => candidate` |
| `maxSessionsPerProxy` | no limit | Most sessions one proxy serves at once. Many providers cap concurrent connections. An entry's `maxSessions` overrides it |
| `failureThreshold` | 3 | Consecutive failures that send a proxy to rest |
| `cooldownMs` | 60 s | How long a proxy first rests. Each repeat doubles it |
| `maxCooldownMs` | 30 min | The longest rest |
| `cooldownJitter` | 0.25 | Shortens each rest by a random part of up to this fraction, so proxies that failed together don't all return together |
| `whenExhausted` | `'wait'` | When every matching proxy is resting or full: `'wait'` for one, or `'throw'` |
| `acquireTimeoutMs` | 60 s | Longest wait before `acquire` throws. 0 waits for ever |
| `verifyExit` | off | `true` or `'first-use'`: check a proxy's exit on its first session and after each rest. `'every-session'`: check every session, for gateways whose exit changes per session |

### Choosing a proxy

- **Tags.** `acquire({ tags })` only hands out proxies whose tags match every requested value (case does not matter). `country` and `kind` also drive the exit check. Any other tag is yours.
- **Sticky keys.** Requests with the same `stickyKey` get the same proxy while it is healthy, waiting for a free slot on it if needed. If it goes to rest, the key moves to another proxy. On a gateway entry, the key is hashed into the `{session}` id, so the provider keeps the same exit IP for it.
- **Gateways.** In a string url, `{session}` is replaced with an id for the session. Or give a function: `url: ({ sessionKey, stickyKey, tags }) => '...'`.

### Health

| Outcome | Reported by | Effect |
|---|---|---|
| `ok` | Hero at `close()`, if nothing else was reported | Clears the failure count and the doubling |
| `proxy-error` | Hero, when the proxy can't be reached, refuses, or the exit lookup fails | Counts toward `failureThreshold` |
| `blocked` | You: `(await hero.upstreamProxyLease).report('blocked')`. Challenge detection ([#52](https://github.com/Stag-Org/hero/issues/52)) can report it later | Counts toward `failureThreshold` |
| `exit-mismatch` | Hero, when the exit check fails | Rests the proxy at once |

```mermaid
flowchart LR
  available([Available]) -->|"failureThreshold failures in a row,<br/>or one exit mismatch"| resting([Resting])
  resting -->|"cooldown over:<br/>back on probation"| available
```

A proxy that comes back from rest is on probation: one more failure sends it back, for twice as long, up to `maxCooldownMs`. An `ok` ends the probation and resets the doubling.

Failures reported by sessions that started before the proxy went to rest don't extend the rest.

### The exit check

With `verifyExit`, Hero asks Core to look up where the proxy exits before the session opens its first page:

- `country` tag: the exit IP must be in that country.
- `kind` tag `residential`, `mobile` or `isp`: the exit IP must not belong to a hosting network.

A failed check fails the session with `ERR_UPSTREAM_PROXY_EXIT` (its `reason` is `country-mismatch`, `hosting-network` or `lookup-failed`) and rests the proxy. The check shares the exit IP lookup Core makes for the timezone, so it adds at most one request to a checked session, through its proxy.

Core needs local IP databases for it:

- `ULX_GEOIP_DB=/path/GeoLite2-City.mmdb` for countries (and timezones).
- `ULX_GEOIP_ASN_DB=/path/GeoLite2-ASN.mmdb` for networks.

Both are free from [MaxMind](https://dev.maxmind.com/geoip/geolite2-free-geolocation-data) with your own account. The ASN database names a network but not its type, so Hero recognizes hosting networks from a list of the large cloud and hosting providers and from words in the network's name. That catches the common cases and misses small hosts. For a stronger check, give the emulator a resolver that sets `isHostingNetwork` from a commercial IP-type database:

```js
const DefaultBrowserEmulator = require('@stag-org/default-browser-emulator').default;
DefaultBrowserEmulator.geoIpResolver = {
  async lookup(ip) {
    const info = await myIpDatabase(ip);
    return { countryCode: info.country, timezoneId: info.timezone, isHostingNetwork: info.isHosting };
  },
};
```

A session can also ask for the check directly, without a pool: `new Hero({ upstreamProxyUrl, upstreamProxyExitCheck: { countryCode: 'US', rejectHostingNetwork: true } })`.

### Stats and events

```js
pool.on('retired', ({ proxy, reason, restMs, restingUntil }) => {});
pool.on('restored', ({ proxy }) => {});
console.table(pool.stats());
// name, tags, state, activeSessions, leases, successes, proxyErrors, blocked,
// exitMismatches, consecutiveFailures, timesRested, restingUntil, lastAcquiredAt
```

Stats, events, errors and a printed lease name a proxy by scheme, username, host and port, or by its `name`. Passwords never appear in them. `lease.url` has the credentials, because the session needs them: don't log it.

### Errors

| Code | Thrown by | Meaning |
|---|---|---|
| `ERR_UPSTREAM_PROXY_CONNECT` | A Hero session | The proxy could not be reached or refused the request |
| `ERR_UPSTREAM_PROXY_EXIT` | Creating a Hero session | The exit check failed. See `reason`, `exitIp`, `exitCountryCode`, `exitAsn` |
| `ERR_PROXY_POOL_EXHAUSTED` | `acquire`, so also the first command of a Hero given the pool | No matching proxy became free in time |
| `ERR_PROXY_POOL_NO_MATCH` | `acquire` | No proxy in the pool has the requested tags |

A session that failed because of its proxy can't be repaired. Close it and start a new one: the pool will lease a healthy proxy.

### Your own provider

Hero takes any object with an `acquire` method in place of a `ProxyPool`. Use this to pull proxies from a provider's API, or to share a pool between processes through your own service.

```js
const provider = {
  async acquire({ tags, stickyKey } = {}) {
    const proxy = await myProxyService.lease(tags, stickyKey);
    return {
      url: proxy.url,
      name: proxy.id, // safe to log
      tags: proxy.tags,
      report: outcome => myProxyService.report(proxy.id, outcome),
      release: () => myProxyService.release(proxy.id),
    };
  },
};
const hero = new Hero({ upstreamProxyUrl: provider });
```

## Limits

- **One client process.** A pool sees only the sessions of the process that created it. Several processes (or several machines) each keep their own counts and rests. A pool shared through Core, or through your own provider as above, is possible follow-up work.
- **No changes mid-session.** The pool picks a proxy when a session starts. It never moves a live session.
- **What counts as a proxy failure.** When an http proxy answers `CONNECT` with an error status such as 502, Hero counts it as a proxy failure, even though some proxies answer that way when the website itself is down. A threshold above 1 keeps one bad website from resting a good proxy.
- **The hosting check is a heuristic** unless your resolver supplies `isHostingNetwork`.
- **The TCP stack and latency of an exit are not checked.**

## Which one to use

| You need | Use |
|---|---|
| Development, or sites that don't check where traffic comes from | 1. No upstream proxy |
| One fixed identity behind one proxy | 2. `upstreamProxyUrl` |
| Many residential or mobile IPs from one provider | 3. A gateway, as a ProxyPool entry with `{session}`, so you also get health tracking and the exit check |
| Several proxies or providers, a cap per proxy, and failing proxies taken out of rotation | 4. `ProxyPool` |
| Proxies leased from your own service, or shared between processes | 4. Your own provider object |

## How other tools compare

Checked against each project's source in December 2026.

- **Stealth browsers** take one proxy per browser or context and leave rotation to the caller. Patchright uses Playwright's per-context `proxy`. Camoufox (now Camoucat) looks up the exit's timezone and country for each context and fails it if the lookup fails. nodriver sets a proxy per browser context through CDP, with a local forwarder for credentials.
- **Botasaurus** cycles through a list once per task, or calls your function per task. **Scrapling** has a `ProxyRotator` with a pluggable strategy and makes a new context per fetch. Neither tracks health.
- **Crawlee** keeps health in its `SessionPool`: an error score that rises by 1 per failure and falls by 0.5 per success, with sessions retired at 3 or after 50 uses, and status codes 401, 403 and 429 counted as blocked. **scrapy-rotating-proxies** marks a proxy dead on its first failure and rests it from 5 minutes up to an hour, with random jitter.

Hero's pool borrows the pluggable provider (Crawlee's `newUrlFunction`, Botasaurus's function), the capped and jittered rest (scrapy-rotating-proxies), and the exit check (Camoufox). It adds per-proxy concurrency caps, sticky keys that also pin a gateway's exit, and proxy errors with a stable code.
