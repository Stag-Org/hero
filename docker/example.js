"use strict";
/** biome-ignore-all lint/correctness/noUndeclaredDependencies: runs in the Docker image, which installs the Hero packages it loads */
/** biome-ignore-all lint/suspicious/noConsole: a command-line script: the console is its output */
// Opens a page in displayMode "virtual" (from ULX_DISPLAY_MODE) and prints what it read. Core runs
// in this process (see docs/advanced-concepts/deployment.md, "Fullstack").
const { default: Hero, ConnectionToHeroCore } = require('@stag-org/hero');
const HeroCore = require('@stag-org/hero-core').default;
const { TransportBridge } = require('@stag-org/net');
(async () => {
    const url = process.argv[2] ?? 'https://example.org';
    const core = new HeroCore();
    const bridge = new TransportBridge();
    core.addConnection(bridge.transportToClient);
    const hero = new Hero({ connectionToCore: new ConnectionToHeroCore(bridge.transportToCore) });
    try {
        await hero.goto(url);
        const title = await hero.document.title;
        const readings = await hero.getJsValue(`({
      userAgent: navigator.userAgent,
      screen: screen.width + 'x' + screen.height,
      window: outerWidth + 'x' + outerHeight,
      webgl: !!document.createElement('canvas').getContext('webgl'),
    })`);
        const screenshot = await hero.activeTab.takeScreenshot();
        console.log(JSON.stringify({ url, title, ...readings, screenshotBytes: screenshot.length }));
    }
    finally {
        await hero.close();
        await core.close();
    }
})().catch(error => {
    console.error(error);
    process.exit(1);
});
//# sourceMappingURL=example.js.map