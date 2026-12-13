"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const child_process_1 = require("child_process");
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const MacChromeBundle_1 = require("../lib/MacChromeBundle");
const describeOnMac = process.platform === 'darwin' ? describe : describe.skip;
let tmpDir;
let appCounter = 0;
beforeAll(() => {
    tmpDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'mac-chrome-bundle-'));
});
afterAll(() => {
    Fs.rmSync(tmpDir, { recursive: true, force: true });
});
// A minimal signed app laid out like Hero's download: <dir>/<version>/Google Chrome.app
function createSignedApp(options = {}) {
    const { bundleId = 'com.google.Chrome', version = '143.0.7499.193' } = options;
    appCounter += 1;
    const parentDir = options.parentDir ?? Path.join(tmpDir, `install-${appCounter}`);
    const appPath = Path.join(parentDir, version, 'Google Chrome.app');
    Fs.mkdirSync(Path.join(appPath, 'Contents', 'MacOS'), { recursive: true });
    Fs.writeFileSync(Path.join(appPath, 'Contents', 'MacOS', 'Google Chrome'), '#!/bin/sh\necho ok\n', {
        mode: 0o755,
    });
    Fs.writeFileSync(Path.join(appPath, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>Google Chrome</string>
  <key>CFBundleIdentifier</key><string>${bundleId}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
</dict>
</plist>
`);
    (0, child_process_1.execFileSync)('/usr/bin/codesign', ['--sign', '-', appPath]);
    return appPath;
}
function getBundleId(appPath) {
    return (0, child_process_1.execFileSync)('/usr/bin/plutil', [
        '-extract',
        'CFBundleIdentifier',
        'raw',
        '-o',
        '-',
        Path.join(appPath, 'Contents', 'Info.plist'),
    ])
        .toString()
        .trim();
}
function isSignatureValid(appPath) {
    try {
        (0, child_process_1.execFileSync)('/usr/bin/codesign', ['--verify', '--strict', appPath], { stdio: 'ignore' });
        return true;
    }
    catch {
        return false;
    }
}
function executablePath(appPath) {
    return Path.join(appPath, 'Contents', 'MacOS', 'Google Chrome');
}
test('finds the app bundle of a Mac executable', () => {
    const appPath = Path.join(Path.sep, 'cache', 'ulixee', 'chrome', '143.0.7499.193', 'Google Chrome.app');
    expect((0, MacChromeBundle_1.getAppBundlePath)(executablePath(appPath))).toBe(appPath);
    expect((0, MacChromeBundle_1.getAppBundlePath)(Path.join(Path.sep, 'cache', 'chrome', 'chrome'))).toBe(null);
    expect((0, MacChromeBundle_1.getAppBundlePath)('random-invalid-path')).toBe(null);
});
describeOnMac('ensureChromeBundleId', () => {
    test('gives a Google Chrome bundle its own bundle ID and a valid signature', async () => {
        const appPath = createSignedApp();
        await (0, MacChromeBundle_1.ensureChromeBundleId)(appPath, '143.0.7499.193');
        expect(getBundleId(appPath)).toBe(MacChromeBundle_1.heroChromeBundleId);
        expect(isSignatureValid(appPath)).toBe(true);
        expect((0, child_process_1.execFileSync)(executablePath(appPath)).toString().trim()).toBe('ok');
        expect(Fs.existsSync(`${appPath}.bundle-id-lock`)).toBe(false);
        // a second call has nothing to do
        const infoPlist = Path.join(appPath, 'Contents', 'Info.plist');
        const { mtimeMs } = Fs.statSync(infoPlist);
        await (0, MacChromeBundle_1.ensureChromeBundleId)(appPath, '143.0.7499.193');
        expect(Fs.statSync(infoPlist).mtimeMs).toBe(mtimeMs);
    });
    test('can be called by several launches at once', async () => {
        const appPath = createSignedApp();
        await Promise.all(Array.from({ length: 8 }, () => (0, MacChromeBundle_1.ensureChromeBundleId)(appPath, '143.0.7499.193')));
        expect(getBundleId(appPath)).toBe(MacChromeBundle_1.heroChromeBundleId);
        expect(isSignatureValid(appPath)).toBe(true);
        expect(Fs.existsSync(`${appPath}.bundle-id-lock`)).toBe(false);
    });
    test('leaves other bundle IDs alone', async () => {
        const appPath = createSignedApp({ bundleId: 'com.example.Browser' });
        await (0, MacChromeBundle_1.ensureChromeBundleId)(appPath, '143.0.7499.193');
        expect(getBundleId(appPath)).toBe('com.example.Browser');
        expect(isSignatureValid(appPath)).toBe(true);
    });
    test('rejects a bundle that something replaced with another Chrome version', async () => {
        const appPath = createSignedApp({ version: '158.0.8127.108' });
        await expect((0, MacChromeBundle_1.ensureChromeBundleId)(appPath, '143.0.7499.193')).rejects.toThrow(MacChromeBundle_1.ChromeVersionMismatchError);
        expect(getBundleId(appPath)).toBe('com.google.Chrome');
        // a different build of the same major version is fine
        await expect((0, MacChromeBundle_1.ensureChromeBundleId)(appPath, '158.0.8127.91')).resolves.toBe(undefined);
    });
    test('finishes a change that a process left half done', async () => {
        const appPath = createSignedApp();
        (0, child_process_1.execFileSync)('/usr/bin/plutil', [
            '-replace',
            'CFBundleIdentifier',
            '-string',
            MacChromeBundle_1.heroChromeBundleId,
            Path.join(appPath, 'Contents', 'Info.plist'),
        ]);
        const lockPath = `${appPath}.bundle-id-lock`;
        Fs.mkdirSync(lockPath);
        const anHourAgo = new Date(Date.now() - 60 * 60e3);
        Fs.utimesSync(lockPath, anHourAgo, anHourAgo);
        expect(isSignatureValid(appPath)).toBe(false);
        await (0, MacChromeBundle_1.ensureChromeBundleId)(appPath, '143.0.7499.193');
        expect(isSignatureValid(appPath)).toBe(true);
        expect(Fs.existsSync(lockPath)).toBe(false);
    });
});
describeOnMac('prepareMacChromeBundle', () => {
    const originalBrowsersDir = process.env.BROWSERS_DIR;
    afterAll(() => {
        if (originalBrowsersDir === undefined)
            delete process.env.BROWSERS_DIR;
        else
            process.env.BROWSERS_DIR = originalBrowsersDir;
    });
    test("only changes a Chrome in Hero's download folder", async () => {
        const browsersDir = Path.join(tmpDir, 'browsers');
        process.env.BROWSERS_DIR = browsersDir;
        const heroApp = createSignedApp({ parentDir: browsersDir });
        const otherApp = createSignedApp();
        for (const appPath of [heroApp, otherApp]) {
            await (0, MacChromeBundle_1.prepareMacChromeBundle)({
                name: 'chrome',
                fullVersion: '143.0.7499.193',
                executablePath: executablePath(appPath),
                launchArguments: [],
                isInstalled: true,
            });
        }
        expect(getBundleId(heroApp)).toBe(MacChromeBundle_1.heroChromeBundleId);
        expect(getBundleId(otherApp)).toBe('com.google.Chrome');
    });
});
//# sourceMappingURL=MacChromeBundle.test.js.map