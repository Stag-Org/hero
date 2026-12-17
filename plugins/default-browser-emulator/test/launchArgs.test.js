"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const configureBrowserLaunchArgs_1 = require("../lib/helpers/configureBrowserLaunchArgs");
const index_1 = require("../index");
// #39: flags whose effect a page can measure must not come back
describe('Chrome launch flags', () => {
    it.each([
        ['headless', { showChrome: false }],
        ['headed', { showChrome: true }],
        ['headless without a GPU', { showChrome: false, disableGpu: true }],
    ])('leaves out every page-measurable flag (%s)', (_name, options) => {
        const engine = index_1.default.default();
        engine.launchArguments.length = 0;
        (0, configureBrowserLaunchArgs_1.configureBrowserLaunchArgs)(engine, options);
        const disabledFeatures = engine.launchArguments
            .filter(arg => arg.startsWith('--disable-features='))
            .flatMap(arg => arg.slice('--disable-features='.length).split(','));
        for (const flag of configureBrowserLaunchArgs_1.removedPageMeasurableFlags) {
            if (flag.startsWith('--disable-features=')) {
                expect(disabledFeatures).not.toContain(flag.slice('--disable-features='.length));
            }
            else {
                expect(engine.launchArguments).not.toContain(flag);
            }
        }
        // still there: what Hero needs
        expect(engine.launchArguments).toContain('--disable-blink-features=AutomationControlled');
        expect(engine.launchArguments).toContain('--no-startup-window');
        // kept on purpose: without it a server has no media devices at all (see #39)
        expect(engine.launchArguments).toContain('--use-fake-device-for-media-stream');
    });
});
//# sourceMappingURL=launchArgs.test.js.map