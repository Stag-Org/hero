"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_1 = require("@stag-org/unblocked-agent-testing/index");
const child_process_1 = require("child_process");
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const index_2 = require("../index");
const VirtualDisplay_1 = require("../lib/VirtualDisplay");
const env_1 = require("../env");
// displayMode "virtual": headed Chrome on an Xvfb display that Hero starts and stops (Linux only)
const hasXvfb = process.platform === 'linux' && !!findInPath('Xvfb');
const describeWithXvfb = hasXvfb ? describe : describe.skip;
afterEach(index_1.Helpers.afterEach);
afterAll(index_1.Helpers.afterAll);
beforeEach(() => {
    index_1.TestLogger.testNumber += 1;
});
describeWithXvfb('virtual display', () => {
    it('runs headed Chrome on one shared Xvfb display and stops it with the last browser', async () => {
        const browsers = [1, 2].map(() => {
            // spread: a plain engine object, so each Browser keeps its own launch arguments
            const browser = new index_2.Browser({ ...index_1.BrowserUtils.defaultBrowserEngine }, undefined, {
                displayMode: 'virtual',
            });
            index_1.Helpers.needsClosing.push(browser);
            return browser;
        });
        await Promise.all(browsers.map(x => x.launch()));
        // both browsers share this process's one display
        const xvfbPid = VirtualDisplay_1.default.current?.pid;
        expect(xvfbPids()).toContain(xvfbPid);
        expect(browsers[0].engine.isHeaded).toBe(true);
        expect(browsers[0].engine.launchArguments).not.toContain('--headless=new');
        const logger = index_1.TestLogger.forTest(module);
        const page = await (await browsers[0].newContext({ logger })).newPage();
        await page.navigate('about:blank');
        const readings = await page.evaluate(`(() => {
      const gl = document.createElement('canvas').getContext('webgl');
      return {
        userAgent: navigator.userAgent,
        // the Xvfb screen, not headless Chrome's 800 x 600 default
        screen: screen.width,
        webgl: gl ? gl.getParameter(gl.VERSION) : null,
      };
    })()`);
        expect(readings.userAgent).not.toContain('HeadlessChrome');
        expect(readings.screen).toBe(env_1.default.virtualDisplaySize[0]);
        // without a GPU, headed Chrome needs --enable-unsafe-swiftshader to have WebGL at all
        expect(readings.webgl).toContain('WebGL 1.0');
        expect(browsers[0].rendering?.renderer).toBeTruthy();
        const screenshot = await page.screenshot({ format: 'png' });
        expect(screenshot.length).toBeGreaterThan(100);
        await browsers[0].close();
        expect(VirtualDisplay_1.default.current?.pid).toBe(xvfbPid);
        await browsers[1].close();
        expect(VirtualDisplay_1.default.current).toBeUndefined();
        expect(xvfbPids()).not.toContain(xvfbPid);
    });
    it('leaves headless browsers headless', () => {
        const headless = new index_2.Browser({ ...index_1.BrowserUtils.defaultBrowserEngine }, undefined, {
            displayMode: 'headless',
        });
        index_1.Helpers.needsClosing.push(headless);
        expect(headless.engine.launchArguments).toContain('--headless=new');
        expect(headless.engine.isVirtualDisplay).toBe(false);
    });
});
describe('virtual display requirements', () => {
    it('names the Xvfb package when Xvfb is missing', async () => {
        if (process.platform !== 'linux') {
            await expect(VirtualDisplay_1.default.assertSupported()).rejects.toThrow('needs Linux');
            return;
        }
        const emptyDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'no-xvfb-'));
        const path = process.env.PATH;
        process.env.PATH = emptyDir;
        try {
            await expect(VirtualDisplay_1.default.assertSupported()).rejects.toThrow('apt-get install xvfb');
        }
        finally {
            process.env.PATH = path;
            Fs.rmSync(emptyDir, { recursive: true, force: true });
        }
    });
    it('rejects an unknown display mode', () => {
        expect(() => new index_2.Browser({ ...index_1.BrowserUtils.defaultBrowserEngine }, undefined, {
            displayMode: 'offscreen',
        })).toThrow('displayMode must be one of headless, headed, virtual');
    });
});
function xvfbPids() {
    try {
        return (0, child_process_1.execFileSync)('pgrep', ['-x', 'Xvfb'], { encoding: 'utf8' })
            .split('\n')
            .filter(Boolean)
            .map(Number);
    }
    catch {
        return [];
    }
}
function findInPath(name) {
    for (const dir of (process.env.PATH ?? '').split(Path.delimiter)) {
        if (dir && Fs.existsSync(Path.join(dir, name)))
            return Path.join(dir, name);
    }
    return undefined;
}
//# sourceMappingURL=VirtualDisplay.test.js.map