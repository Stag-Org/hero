# Introduction

> Hero is a free and open source headless browser that's written in NodeJs, built on top of Chrome, and designed for easy and reliable scraping.

A few cool highlights about Hero:

- [x] **Built for scraping** - it's the first modern headless browsers designed specifically for scraping instead of just automated testing.
- [x] **Designed for web developers** - We've recreated a fully compliant DOM directly in NodeJS allowing you bypass the headaches of previous scraper tools.
- [x] **Powered by Chrome** - The powerful Chrome engine sits under the hood, allowing for lightning fast rendering.
- [x] **Emulates any modern browser** - Emulators make it easy to disguise your script as practically any browser.
- [x] **Avoids detection along the entire stack** - Don't be blocked because of TLS fingerprints in your networking stack.

## Installation

To get started using Hero in your project, we have a "playground" that allows you to run examples out of the box. It can be installed using the following commands:

```bash
pnpm add @stag-org/hero-playground
```

If pnpm blocks dependency scripts, run `pnpm approve-builds`. Review the list and approve only the trusted packages this installation needs for Chrome, the SQLite binding (`better-sqlite3`), and the Hero socket worker (`@stag-org/unblocked-agent-mitm-socket`). Then run `pnpm install` again.

You can drop the "-playground" whenever you want and use Hero directly (the core functionality is exactly the same):

```bash
pnpm add @stag-org/hero
```

`@stag-org/hero` needs a running Hero Core to connect to. On your own machine, start one with
`pnpm exec hero-core start` (from `@stag-org/hero-core`): it registers itself, so `new Hero()` finds
it with no options. Its settings, including the [operator switches](./configuration.md#operator-switches),
are environment variables of that command. To run Core and Chrome in a container instead, use the
[Docker Service](../advanced-concepts/docker-service.md). For a Core on another machine, start a `CoreServer` (see
[Running Core for More Than One Client](../advanced-concepts/multiple-clients.md)) and pass its
address and token as `connectionToCore`, or set `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN`.

## Usage

Hero provides access to the W3C DOM specification without the need for Puppeteer's complicated evaluate callbacks and multi-context switching:

```js
const Hero = require('@stag-org/hero-playground');

(async () => {
  const hero = new Hero();
  await hero.goto('https://example.org');
  const title = await hero.document.title;
  const intro = await hero.document.querySelector('p').textContent;
  await hero.close();
})();
```

## Contributing

We'd love your help in making Hero a better tool. Please don't hesitate to send a pull request.
