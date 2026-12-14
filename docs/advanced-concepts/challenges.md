# Challenge Pages

> Hero recognises bot-check pages (an interstitial such as Cloudflare's "Just a moment..." or an embedded widget such as Turnstile), waits for them to clear, clicks a widget's checkbox once with human-like input, and reports the outcome.

Protected sites often answer a first request with a challenge instead of the page. An interstitial runs its checks and then reloads or redirects to the real page. A widget sits inside the real page, in a frame, and may ask for one click on a checkbox. A browser that passes the checks is let through without anything else.

Without help, `goto` resolves when the challenge page has loaded, and selectors for the real page find nothing. Hero can wait the challenge out for you.

## Usage

```js
import Hero from '@stag-org/hero';

const hero = new Hero();

// wait out an interstitial before goto resolves, and resolve with the page behind it
const resource = await hero.goto('https://example.com/', { handleChallenges: true });

// or wait for any challenge on the current page, for example a widget on a sign-in form
const result = await hero.waitForChallenge({ timeoutMs: 30e3 });
if (result && result.outcome !== 'passed') {
  // a challenge did not clear: change proxy or identity, or try later
}

// every challenge this tab met
const challenges = await hero.activeTab.getChallenges();
```

`waitForChallenge` resolves with `null` when the page holds no challenge, and otherwise with:

- `vendor` and `kind` (`interstitial` or `widget`).
- `outcome`: `passed` when the challenge cleared, `failed` when Hero clicked the checkbox and it still did not clear, `timeout` when it did not clear in time without a click.
- `durationMs`, `url`, `didClick`, and `handledBy` (`hero` or `handler`, see below).

`handleChallenges` is off by default. Pass `true`, or `{ timeoutMs }` to change the wait (30 seconds by default). When no challenge is visible yet, `waitForChallenge` (and `goto` with `handleChallenges`) waits for the page to load, frames included, for at most 10 seconds, and then looks once more, so a widget that loads late is still found. On a page without a challenge, that wait is the only cost.

## What Hero does

- **Detection.** Detectors look at the tab's main document (status, headers and the start of the body, as recorded by the MITM proxy) and at the tab's frames. The Cloudflare detector combines:

  - the `cf-mitigated: challenge` response header;
  - a 403, 429 or 503 document whose body loads Cloudflare's challenge platform;
  - a frame loaded from `challenges.cloudflare.com/cdn-cgi/challenge-platform/`.

  The signals live in one data file, `core/lib/challenges/challengeSignals.ts`, because they change.

- **Interstitials.** Hero waits. The challenge counts as passed when the tab's main document is a page that is not a challenge.
- **Widgets.** Hero finds the first checkbox in the widget's frame through the DevTools protocol, including inside closed shadow roots, without running script in the page. Once the checkbox stops moving it scrolls it into view and clicks it through the human emulator (mouse movement, then the click), once. The challenge counts as passed when the widget fills its response field in the page (`cf-turnstile-response`) or disappears.
- **One attempt.** Hero never clicks twice and never retries. A challenge that does not clear in time reports `failed` or `timeout`, and what to do next is up to you.

Hero solves no image, audio or puzzle CAPTCHA.

## Records

Every challenge is stored in the session database (table `Challenges`, one row when detected and one when resolved), so replay shows it. The session summary given to Core plugins (`onClosed`) carries `challenges`: totals per outcome, the session's user agent and upstream proxy (protocol and host only), and each result. The share of challenges that pass is a direct measure of how well the session's identity holds up.

## Custom detectors and handlers

Detectors and a handler are registered on Core:

```js
import Core from '@stag-org/hero-core';

// add a detector for another vendor
Core.challengeDetectors.push({
  id: 'my-vendor',
  detect({ document, frames }) {
    if (document.statusCode === 403 && document.body.includes('my-vendor-challenge')) {
      return { vendor: 'my-vendor', kind: 'interstitial' };
    }
    return null;
  },
});

// hand challenges to your own code (or an outside service)
Core.onChallenge = async (challenge, tab) => {
  if (challenge.vendor !== 'my-vendor') return; // let Hero wait as usual
  const solved = await mySolver(challenge.url);
  return solved ? 'passed' : 'failed';
};
```

A handler that returns an outcome ends the wait with that outcome. A handler that returns nothing lets Hero continue as usual, and the result says `handledBy: 'handler'`.

## Terms of use

Challenges are how a site says who it wants to serve. You are responsible for following the terms of use of the sites you visit.
