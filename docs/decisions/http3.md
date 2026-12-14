# Decision: HTTP/3 in Hero

**Status:** decided December 2026: **wait**. Revisit when one of the triggers below happens.

## Question

Real Chrome switches to HTTP/3 (QUIC over UDP) with sites that advertise it (`alt-svc: h3`). Hero's browser never does, and neither does `hero.request()`: Chrome talks to Hero's MITM proxy, and the MITM layer speaks only HTTP/1.1 and HTTP/2 to websites. Can a site tell, and should Hero build HTTP/3?

## Findings

1. **How common HTTP/3 is.** Cloudflare saw HTTP/3 on 21% of requests in 2025 (HTTP/2 50%, HTTP/1.x 29%), "largely unchanged" from 2024 ([Cloudflare Radar 2025 year in review](https://blog.cloudflare.com/radar-2025-year-in-review/)). So a large minority of real Chrome traffic to sites that offer HTTP/3 uses it, and the rest falls back to TCP (UDP blocked, first visit before `alt-svc` is known, middleboxes).
2. **Chrome behind a proxy does not use HTTP/3 either.** Chrome sends QUIC only on direct connections; with an HTTP, HTTPS or SOCKS proxy configured it uses TCP. Hero always sends traffic through an upstream proxy in production (it runs inside AWS, with residential or mobile proxies for exit IPs), and HTTP CONNECT proxies cannot carry UDP at all. A real Chrome behind the same proxy looks exactly like Hero on this point: it never upgrades.
3. **A QUIC stack that imitates Chrome exists.** [uquic](https://github.com/refraction-networking/uquic) (from the uTLS authors, MIT) is a fork of quic-go that shapes the QUIC Initial packet and transport parameters. In November 2026 it was active (last commit 2026-11-18) and had presets for Chrome 115 and Chrome 146 (IPv4 and IPv6) plus Firefox 116. Its presets lag Chrome by about a year, and the fork split from quic-go v0.37 in 2023, so HTTP/3 framing (QPACK, SETTINGS, priorities) would still need its own Chrome emulation.
4. **What building it would take.**
   - The Go MITM socket would need a QUIC client (uquic) next to its TCP/uTLS path, and a way to pass UDP through the upstream proxy: SOCKS5 UDP ASSOCIATE (rarely offered by proxy providers) or MASQUE/CONNECT-UDP (very rarely offered).
   - Node.js has no stable QUIC client, so the HTTP/3 layer (request headers, QPACK, Chrome's HTTP/3 SETTINGS and priority frames) would live in Go too, unlike HTTP/2 today.
   - To let the browser itself use HTTP/3, the MITM proxy would have to accept QUIC from Chrome, which Chrome does not do through a configured proxy. Only `hero.request()` (direct requests) could use it.
   - Each Chrome release would need its QUIC fingerprint captured and checked, like the TLS ClientHello today (#6).

## Decision

Wait. With the upstream proxies Hero runs behind, real Chrome does not use HTTP/3 either, so never upgrading is the expected behaviour, and the build (a QUIC path in the Go socket, UDP through proxies, an HTTP/3 layer, per-release fingerprints) is large.

Revisit if:

- Hero starts running without an upstream proxy, or with proxies that carry UDP (SOCKS5 UDP or MASQUE), in production; or
- a target site is shown to treat "Chrome over HTTP/2 to an `h3` origin" as a bot signal for proxied traffic; or
- uquic (or a successor) keeps current Chrome presets and Node.js ships a stable QUIC client.
