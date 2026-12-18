"use strict";
// NOTE: Ulixee Hero ran this against a Ulixee Cloud. This fork has no Cloud (see docs/futures/cloud.md):
// start examples/server.ts and pass its address and token to Hero as connectionToCore, or import
// Hero from @stag-org/hero-playground to run Core in this process.
Object.defineProperty(exports, "__esModule", { value: true });
const hero_1 = require("@stag-org/hero");
const Fs = require("fs");
const sessionPath = `${__dirname}/previousSession.json`;
// the session token lets this script (on a new connection) continue the session. Keep it private.
const { sessionId: resumeSessionId, sessionToken: resumeSessionToken } = Fs.existsSync(sessionPath)
    ? JSON.parse(Fs.readFileSync(sessionPath, 'utf8'))
    : {};
(async () => {
    const hero = new hero_1.default({
        showChromeInteractions: true, // disable to remove mouse movements and node highlights (can be detected by page!)
        showChrome: true,
        sessionKeepAlive: true,
        resumeSessionId,
        resumeSessionToken,
        resumeSessionStartLocation: 'currentLocation', // 'currentLocation | pageStart', // default: currentLocation
    });
    const sessionId = await hero.sessionId;
    const sessionToken = await hero.sessionToken;
    Fs.writeFileSync(sessionPath, JSON.stringify({ sessionId, sessionToken }), { mode: 0o600 });
    await hero.goto('https://ulixee.org');
    await hero.waitForPaintingStable();
    await hero.click(hero.document.querySelector('h1'));
    await hero.click(hero.document.querySelector('.search-form  input'));
    // Uncomment one by one to see changes load
    // await hero.type('flightss');
    //
    // await hero.interact({ click: hero.document.querySelectorAll('.datasets .description')[4] });
    //
    // await hero.waitForLocation('change');
    // await hero.waitForPaintingStable();
    //
    // await hero.interact({ click: hero.document.querySelector('.related-datasets a') });
    //
    // await hero.click(hero.document.querySelector('a[href="/pricing"]'));
    await hero.close();
})();
//# sourceMappingURL=sessionResume.js.map