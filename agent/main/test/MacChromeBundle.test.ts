import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import {
  ChromeVersionMismatchError,
  ensureChromeBundleId,
  getAppBundlePath,
  heroChromeBundleId,
  prepareMacChromeBundle,
} from '../lib/MacChromeBundle';

const describeOnMac = process.platform === 'darwin' ? describe : describe.skip;

let tmpDir: string;
let appCounter = 0;

beforeAll(() => {
  tmpDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'mac-chrome-bundle-'));
});

afterAll(() => {
  Fs.rmSync(tmpDir, { recursive: true, force: true });
});

// A minimal signed app laid out like Hero's download: <dir>/<version>/Google Chrome.app
function createSignedApp(
  options: { bundleId?: string; version?: string; parentDir?: string } = {},
): string {
  const { bundleId = 'com.google.Chrome', version = '143.0.7499.193' } = options;
  appCounter += 1;
  const parentDir = options.parentDir ?? Path.join(tmpDir, `install-${appCounter}`);
  const appPath = Path.join(parentDir, version, 'Google Chrome.app');
  Fs.mkdirSync(Path.join(appPath, 'Contents', 'MacOS'), { recursive: true });
  Fs.writeFileSync(
    Path.join(appPath, 'Contents', 'MacOS', 'Google Chrome'),
    '#!/bin/sh\necho ok\n',
    {
      mode: 0o755,
    },
  );
  Fs.writeFileSync(
    Path.join(appPath, 'Contents', 'Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>Google Chrome</string>
  <key>CFBundleIdentifier</key><string>${bundleId}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
</dict>
</plist>
`,
  );
  execFileSync('/usr/bin/codesign', ['--sign', '-', appPath]);
  return appPath;
}

function getBundleId(appPath: string): string {
  return execFileSync('/usr/bin/plutil', [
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

function isSignatureValid(appPath: string): boolean {
  try {
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', appPath], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function executablePath(appPath: string): string {
  return Path.join(appPath, 'Contents', 'MacOS', 'Google Chrome');
}

test('finds the app bundle of a Mac executable', () => {
  const appPath = Path.join(
    Path.sep,
    'cache',
    'ulixee',
    'chrome',
    '143.0.7499.193',
    'Google Chrome.app',
  );
  expect(getAppBundlePath(executablePath(appPath))).toBe(appPath);
  expect(getAppBundlePath(Path.join(Path.sep, 'cache', 'chrome', 'chrome'))).toBe(null);
  expect(getAppBundlePath('random-invalid-path')).toBe(null);
});

describeOnMac('ensureChromeBundleId', () => {
  test('gives a Google Chrome bundle its own bundle ID and a valid signature', async () => {
    const appPath = createSignedApp();
    await ensureChromeBundleId(appPath, '143.0.7499.193');
    expect(getBundleId(appPath)).toBe(heroChromeBundleId);
    expect(isSignatureValid(appPath)).toBe(true);
    expect(execFileSync(executablePath(appPath)).toString().trim()).toBe('ok');
    expect(Fs.existsSync(`${appPath}.bundle-id-lock`)).toBe(false);

    // a second call has nothing to do
    const infoPlist = Path.join(appPath, 'Contents', 'Info.plist');
    const { mtimeMs } = Fs.statSync(infoPlist);
    await ensureChromeBundleId(appPath, '143.0.7499.193');
    expect(Fs.statSync(infoPlist).mtimeMs).toBe(mtimeMs);
  });

  test('can be called by several launches at once', async () => {
    const appPath = createSignedApp();
    await Promise.all(
      Array.from({ length: 8 }, () => ensureChromeBundleId(appPath, '143.0.7499.193')),
    );
    expect(getBundleId(appPath)).toBe(heroChromeBundleId);
    expect(isSignatureValid(appPath)).toBe(true);
    expect(Fs.existsSync(`${appPath}.bundle-id-lock`)).toBe(false);
  });

  test('leaves other bundle IDs alone', async () => {
    const appPath = createSignedApp({ bundleId: 'com.example.Browser' });
    await ensureChromeBundleId(appPath, '143.0.7499.193');
    expect(getBundleId(appPath)).toBe('com.example.Browser');
    expect(isSignatureValid(appPath)).toBe(true);
  });

  test('rejects a bundle that something replaced with another Chrome version', async () => {
    const appPath = createSignedApp({ version: '158.0.8127.108' });
    await expect(ensureChromeBundleId(appPath, '143.0.7499.193')).rejects.toThrow(
      ChromeVersionMismatchError,
    );
    expect(getBundleId(appPath)).toBe('com.google.Chrome');
    // a different build of the same major version is fine
    await expect(ensureChromeBundleId(appPath, '158.0.8127.91')).resolves.toBe(undefined);
  });

  test('competing waiters respect a live owner even when the directory is old', async () => {
    const appPath = createSignedApp();
    const lockPath = `${appPath}.bundle-id-lock`;
    const owner = Path.join(lockPath, `owner-${process.pid}-abcd`);
    Fs.mkdirSync(lockPath);
    Fs.writeFileSync(owner, '');
    const old = new Date(Date.now() - 3600000);
    Fs.utimesSync(lockPath, old, old);
    const waiting = Promise.all([
      ensureChromeBundleId(appPath, '143.0.7499.193'),
      ensureChromeBundleId(appPath, '143.0.7499.193'),
    ]);
    await new Promise(resolve => setTimeout(resolve, 250));
    expect(Fs.existsSync(owner)).toBe(true);
    expect(getBundleId(appPath)).toBe('com.google.Chrome');
    Fs.unlinkSync(owner);
    Fs.rmdirSync(lockPath);
    await waiting;
    expect(isSignatureValid(appPath)).toBe(true);
    expect(Fs.existsSync(lockPath)).toBe(false);
  });

  test('finishes a change that a process left half done', async () => {
    const appPath = createSignedApp();
    execFileSync('/usr/bin/plutil', [
      '-replace',
      'CFBundleIdentifier',
      '-string',
      heroChromeBundleId,
      Path.join(appPath, 'Contents', 'Info.plist'),
    ]);
    const lockPath = `${appPath}.bundle-id-lock`;
    Fs.mkdirSync(lockPath);
    const anHourAgo = new Date(Date.now() - 60 * 60e3);
    Fs.utimesSync(lockPath, anHourAgo, anHourAgo);
    expect(isSignatureValid(appPath)).toBe(false);

    await ensureChromeBundleId(appPath, '143.0.7499.193');
    expect(isSignatureValid(appPath)).toBe(true);
    expect(Fs.existsSync(lockPath)).toBe(false);
  });
});

describeOnMac('prepareMacChromeBundle', () => {
  const originalBrowsersDir = process.env.BROWSERS_DIR;
  afterAll(() => {
    if (originalBrowsersDir === undefined) delete process.env.BROWSERS_DIR;
    else process.env.BROWSERS_DIR = originalBrowsersDir;
  });

  test("only changes a Chrome in Hero's download folder", async () => {
    const browsersDir = Path.join(tmpDir, 'browsers');
    process.env.BROWSERS_DIR = browsersDir;
    const heroApp = createSignedApp({ parentDir: browsersDir });
    const otherApp = createSignedApp();

    for (const appPath of [heroApp, otherApp]) {
      await prepareMacChromeBundle({
        name: 'chrome',
        fullVersion: '143.0.7499.193',
        executablePath: executablePath(appPath),
        launchArguments: [],
        isInstalled: true,
      } as any);
    }
    expect(getBundleId(heroApp)).toBe(heroChromeBundleId);
    expect(getBundleId(otherApp)).toBe('com.google.Chrome');
  });
});
