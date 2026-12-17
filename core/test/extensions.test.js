"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const default_browser_emulator_1 = require("@stag-org/default-browser-emulator");
const index_1 = require("../index");
const hero_testing_1 = require("@stag-org/hero-testing");
let koaServer;
let extensionDir;
// Chrome added Extensions.loadUnpacked's enableInIncognito in 146; older Chrome (the weekly 130 and 135 runs)
// refuses sessions with extensions instead
const supportsExtensions = Number(default_browser_emulator_1.defaultBrowserEngine.version.major) >= 146;
const describeWithExtensions = supportsExtensions ? describe : describe.skip;
const describeWithoutExtensions = supportsExtensions ? describe.skip : describe;
function writeExtension(dir, name) {
    const path = Path.join(dir, name);
    Fs.mkdirSync(path, { recursive: true });
    Fs.writeFileSync(Path.join(path, 'manifest.json'), JSON.stringify({
        manifest_version: 3,
        name: `Hero test ${name}`,
        version: '1.0',
        background: { service_worker: 'background.js' },
        content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'], run_at: 'document_end' }],
    }));
    Fs.writeFileSync(Path.join(path, 'background.js'), 'self.started = true;');
    // content scripts run in the extension's own world, but share the DOM with the page
    Fs.writeFileSync(Path.join(path, 'content.js'), `document.documentElement.setAttribute('data-${name}', 'ran');`);
    return path;
}
async function readAttribute(hero, name) {
    for (let i = 0; i < 50; i += 1) {
        const value = await hero.document.documentElement.getAttribute(`data-${name}`);
        if (value)
            return value;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    return null;
}
async function getBrowserId(hero) {
    const session = index_1.Session.get(await hero.sessionId);
    return session.browserContext.browser.id;
}
beforeAll(async () => {
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/extension-page', ctx => {
        ctx.body = '<html><body><h1>Extensions</h1></body></html>';
    });
    extensionDir = Path.join(Path.resolve(index_1.default.dataDir), 'extensions-test');
    Fs.rmSync(extensionDir, { recursive: true, force: true });
    writeExtension(extensionDir, 'ext-one');
});
afterAll(async () => {
    Fs.rmSync(extensionDir, { recursive: true, force: true });
    await hero_testing_1.Helpers.afterAll();
});
afterEach(hero_testing_1.Helpers.afterEach);
describeWithExtensions('on Chrome 146 and newer', () => {
    test('runs an unpacked extension in the session and keeps its pages out of the tabs', async () => {
        const hero = new hero_testing_1.Hero({ extensions: [Path.join(extensionDir, 'ext-one')] });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(`${koaServer.baseUrl}/extension-page`);
        await hero.waitForPaintingStable();
        expect(await readAttribute(hero, 'ext-one')).toBe('ran');
        const session = index_1.Session.get(await hero.sessionId);
        const browser = session.browserContext.browser;
        expect(Object.keys(browser.extensionIdsByPath)).toHaveLength(1);
        expect(await hero.tabs).toHaveLength(1);
        // a relative path is resolved against Core's dataDir, and gets the same browser
        const hero2 = new hero_testing_1.Hero({ extensions: ['extensions-test/ext-one'] });
        hero_testing_1.Helpers.needsClosing.push(hero2);
        await hero2.goto(`${koaServer.baseUrl}/extension-page`);
        expect(await readAttribute(hero2, 'ext-one')).toBe('ran');
        expect(await getBrowserId(hero2)).toBe(browser.id);
    });
    test('does not share a browser with sessions that load other extensions', async () => {
        const withExtension = new hero_testing_1.Hero({ extensions: [Path.join(extensionDir, 'ext-one')] });
        hero_testing_1.Helpers.needsClosing.push(withExtension);
        const without = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(without);
        await without.goto(`${koaServer.baseUrl}/extension-page`);
        await without.waitForPaintingStable();
        await withExtension.goto(`${koaServer.baseUrl}/extension-page`);
        expect(await readAttribute(withExtension, 'ext-one')).toBe('ran');
        // give a content script time it would have needed
        await new Promise(resolve => setTimeout(resolve, 500));
        expect(await without.document.documentElement.getAttribute('data-ext-one')).toBe(null);
        expect(await getBrowserId(without)).not.toBe(await getBrowserId(withExtension));
    });
});
describeWithoutExtensions('on Chrome before 146', () => {
    test('refuses extensions', async () => {
        const hero = new hero_testing_1.Hero({ extensions: [Path.join(extensionDir, 'ext-one')] });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await expect(hero.sessionId).rejects.toThrow('Unpacked extensions need Chrome 146 or newer');
    });
});
test('fails session creation for a folder outside the dataDir or without a manifest', async () => {
    const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-ext-'));
    writeExtension(outside, 'ext-outside');
    try {
        const hero = new hero_testing_1.Hero({ extensions: [Path.join(outside, 'ext-outside')] });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await expect(hero.sessionId).rejects.toThrow('allowExtensionsOutsideDataDir');
        // a symlink inside the dataDir doesn't get around it
        const link = Path.join(extensionDir, 'linked');
        Fs.symlinkSync(Path.join(outside, 'ext-outside'), link, process.platform === 'win32' ? 'junction' : 'dir');
        const linked = new hero_testing_1.Hero({ extensions: [link] });
        hero_testing_1.Helpers.needsClosing.push(linked);
        await expect(linked.sessionId).rejects.toThrow('allowExtensionsOutsideDataDir');
        const noManifest = Path.join(extensionDir, 'no-manifest');
        Fs.mkdirSync(noManifest, { recursive: true });
        const missing = new hero_testing_1.Hero({ extensions: [noManifest] });
        hero_testing_1.Helpers.needsClosing.push(missing);
        await expect(missing.sessionId).rejects.toThrow('has no manifest.json');
    }
    finally {
        Fs.rmSync(outside, { recursive: true, force: true });
    }
});
//# sourceMappingURL=extensions.test.js.map