# Native Mode

By default Hero _emulates_: each session claims to be a Windows or macOS device picked by the user
agent selector, and the emulator makes Chrome report that device (user agent and client hints,
screen, GPU, cores, memory, fonts list, voices and more), partly with scripts injected into every
page and worker.

Native mode does the opposite. The session claims to be the machine Hero runs on, with the Chrome
that runs. Choose it with the `emulation` option of a [Hero session](../basic-client/hero.md) or
the `ULX_EMULATION` environment variable:

```js
const hero = new Hero({ emulation: 'native' });
```

```bash
ULX_EMULATION=native node my-script.js
```

## What changes

- **No injected scripts.** The emulator injects nothing into pages, frames or workers, so a page
  finds no replaced function. Scripts you or another plugin ask for still run, such as the WebRTC
  IP mask (`upstreamProxyIpMask`).
- **No device overrides.** The user agent, `navigator.platform`, client hints, cores, memory,
  screen, window, GPU and fonts are Chrome's own, in pages, frames and workers alike.
- **Headless Chrome.** Its user agent says `HeadlessChrome`. Hero replaces that token with
  `Chrome` and sends Chrome's client hints for this machine with it (an override without them
  would empty `navigator.userAgentData`). A headed session (`displayMode: 'headed'` or
  `'virtual'`) needs no override.
- **Timezone.** The machine's own, or the timezone of the session's public IP when a GeoIP
  resolver is configured, as in an emulated session.
- **Locale, geolocation and viewport** are set only when you pass them, or when `localeFromIp` and
  `geolocationFromIp` ask for the first two.
- **Network.** TLS ClientHello and HTTP/2 settings follow the running Chrome version, and requests
  keep Chrome's own header values in Chrome's order. Linux has no emulator data of its own; Chrome
  sends its headers and HTTP/2 settings the same way on every operating system, so a Linux machine
  uses the Windows data of its Chrome version.

## When to use it

Native mode is strongest on a Windows or macOS machine, ideally headed, where a real browser on a
real machine has nothing for a coherence check to find.

On Linux servers, a session looks like Linux desktop Chrome, a small share of real web traffic,
and every session on one machine looks the same. Use it there for sites where a Linux identity is
acceptable. Emulation is still the default, and the only way to show many Windows and macOS
devices from Linux servers.

## Limits

- One identity per machine: cores, memory, GPU and screen can't vary between sessions.
- The Chrome is one of Hero's Chrome packages, chosen as usual (`userAgent: '~ chrome = 158'`
  picks the version; an operating system in the selector is ignored). Its emulator data must
  exist for this machine's operating system (Windows data for Linux).
- Headless Chrome's screen is the size of its window. Headed on a real display shows the real
  screen.
