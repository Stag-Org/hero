# External Drivers

> `hero.getCdpEndpoint()` lets Patchright or Puppeteer drive a Hero session's browser: Hero launches and prepares Chrome (its Chrome build, the emulated identity, the network layer with Chrome's TLS and HTTP/2 fingerprint), and your existing Playwright-style script does the rest.

Hero has its own client API. Most browser automation is written for Playwright or Puppeteer. Rather than rewrite such a script, you can point it at a Hero session's browser through the Chrome DevTools Protocol (CDP).

## Usage

Create the session with `allowExternalDriver: true`, then connect a CDP client to the endpoint. Use [Patchright](https://github.com/Kaliiiiiiiiii-Vinyzu/patchright), a drop-in build of Playwright that doesn't switch on the DevTools features a page can detect.

`allowExternalDriver` changes how Core launches Chrome, so Core takes it from a client only when the operator allows it where Core runs, or from a script that runs Core in its own process and adds its connection with `{ trusted: true }` (see [Running Core for More Than One Client](multiple-clients.md#a-connection-in-your-own-process)):

```js
import HeroCore from '@stag-org/hero-core';

HeroCore.allowClientLaunchOptions = true;
```

```js
import Hero from '@stag-org/hero';
import { chromium } from 'patchright';

const hero = new Hero({ allowExternalDriver: true, userAgent: '~ windows = 11' });
const browser = await chromium.connectOverCDP(await hero.getCdpEndpoint());

// the session runs in Chrome's default context: the first (only) context Patchright finds
const context = browser.contexts()[0];
const page = await context.newPage();
await page.goto('https://example.org');

// Hero's identity values live in the page's main world; Patchright reads in an isolated world by default
const platform = await page.evaluate(() => navigator.platform, undefined, { isolatedContext: false });

await browser.close(); // disconnects; the browser stays Hero's
await hero.close();
```

Puppeteer connects the same way:

```js
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.connect({ browserWSEndpoint: await hero.getCdpEndpoint() });
const [page] = await browser.pages();
```

You can keep using Hero next to the external client: `hero.tabs` lists the pages the client opens, and Hero commands work on them.

## What you get

Every page in the session's browser gets the session's preparation before it runs any script, including pages the external client opens:

- the user agent, client hints, platform, screen, timezone, locale and the rest of the emulated profile;
- Hero's network layer: requests go through the session's MITM proxy, so they carry Hero's TLS ClientHello and HTTP/2 settings, use the session's upstream proxy, and are recorded as resources in the session database.

A page in a context the client creates itself (`browser.newContext()`) gets the same identity and network, but its own cookies and storage. Use the default context to share the session's cookies.

## What doesn't apply

Hero's own features run only through Hero's API. A script driven through the endpoint doesn't get:

- human-like input: the client's `click()` and `type()` send its own events, not Hero's mouse paths and typing rhythm;
- Hero's waits and DOM queries (the awaited DOM, `waitForPaintingStable`, `waitForElement`), and the [challenge](challenges.md) handling in `goto`.

## Driver traces

The CDP client's own commands can show on the page. Patchright keeps the `Runtime` domain off and runs its code in isolated worlds, so with Patchright the page sees what it sees in a normal Hero session. Hero's leak tests (`end-to-end/test/externalDriver.test.ts`, part of the Stealth Score) check this: no formatted error stacks, no calls into the page's `console` or `JSON.stringify`, no getter reads, `navigator.webdriver` false.

Stock Playwright and Puppeteer switch `Runtime` on when they attach. A page can detect that: Chrome then formats the stack of every error the page logs, so an `Error.prepareStackTrace` hook fires (#38's probe). Measured with Playwright 1.63 on Chrome 158: 7 calls on the top page and 6 in a child frame on load, 9 to 12 after one `page.evaluate`. Use them only for sites that don't look.

## Security

The endpoint is full control of the browser: any page, any file Chrome can open, the session's cookies. Hero protects it this way:

- Chrome listens on `127.0.0.1` on a random port, so only programs on the machine that runs Core can connect. A client on another machine, eg one that [connects to a remote Core](client-vs-core.md), can't reach it.
- A session with `allowExternalDriver` gets a browser of its own, never shared with another session.

Anything else running on that machine can still connect while the session is open. Don't use `allowExternalDriver` on a machine you share with code you don't trust.

## Limits

- One session per browser, in Chrome's default context (`allowExternalDriver` turns on `disableIncognito` for you).
- Chrome must be started by Hero: the endpoint isn't available in `mode: 'browserless'`.
- In a normal session (no `allowExternalDriver`), Hero lets a tab that another client opens outside the session's context run, but doesn't prepare it, and Hero's proxy refuses its requests.
