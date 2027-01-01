import { BrowserUtils, Helpers, TestLogger } from '@stag-org/unblocked-agent-testing/index';
import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { Browser } from '../index';
import VirtualDisplay from '../lib/VirtualDisplay';
import env from '../env';

// displayMode "virtual": headed Chrome on an Xvfb display that Hero starts and stops (Linux only)
const hasXvfb = process.platform === 'linux' && !!findInPath('Xvfb');
const describeWithXvfb = hasXvfb ? describe : describe.skip;

afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);
beforeEach(() => {
  TestLogger.testNumber += 1;
});

describeWithXvfb('virtual display', () => {
  it('runs headed Chrome on one shared Xvfb display and stops it with the last browser', async () => {
    const browsers = [1, 2].map(() => {
      // spread: a plain engine object, so each Browser keeps its own launch arguments
      const browser = new Browser({ ...BrowserUtils.defaultBrowserEngine }, undefined, {
        displayMode: 'virtual',
      });
      Helpers.needsClosing.push(browser);
      return browser;
    });
    await Promise.all(browsers.map(x => x.launch()));

    // both browsers share this process's one display
    const xvfbPid = VirtualDisplay.current?.pid;
    expect(xvfbPids()).toContain(xvfbPid);
    expect(browsers[0].engine.isHeaded).toBe(true);
    expect(browsers[0].engine.launchArguments).not.toContain('--headless=new');

    const logger = TestLogger.forTest(module);
    const page = await (await browsers[0].newContext({ logger })).newPage();
    await page.navigate('about:blank');
    const readings = await page.evaluate<{
      userAgent: string;
      screen: number;
      webgl: string;
    }>(`(() => {
      const gl = document.createElement('canvas').getContext('webgl');
      return {
        userAgent: navigator.userAgent,
        // the Xvfb screen, not headless Chrome's 800 x 600 default
        screen: screen.width,
        webgl: gl ? gl.getParameter(gl.VERSION) : null,
      };
    })()`);
    expect(readings.userAgent).not.toContain('HeadlessChrome');
    expect(readings.screen).toBe(env.virtualDisplaySize[0]);
    // without a GPU, headed Chrome needs --enable-unsafe-swiftshader to have WebGL at all
    expect(readings.webgl).toContain('WebGL 1.0');
    expect(browsers[0].rendering?.renderer).toBeTruthy();

    const screenshot = await page.screenshot({ format: 'png' });
    expect(screenshot.length).toBeGreaterThan(100);

    await browsers[0].close();
    expect(VirtualDisplay.current?.pid).toBe(xvfbPid);
    await browsers[1].close();
    expect(VirtualDisplay.current).toBeUndefined();
    expect(xvfbPids()).not.toContain(xvfbPid);
  });

  it('leaves headless browsers headless', () => {
    const headless = new Browser({ ...BrowserUtils.defaultBrowserEngine }, undefined, {
      displayMode: 'headless',
    });
    Helpers.needsClosing.push(headless);
    expect(headless.engine.launchArguments).toContain('--headless=new');
    expect(headless.engine.isVirtualDisplay).toBe(false);
  });
});

describe('virtual display requirements', () => {
  it('names the Xvfb package when Xvfb is missing', async () => {
    if (process.platform !== 'linux') {
      await expect(VirtualDisplay.assertSupported()).rejects.toThrow('needs Linux');
      return;
    }
    const emptyDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'no-xvfb-'));
    const path = process.env.PATH;
    process.env.PATH = emptyDir;
    try {
      await expect(VirtualDisplay.assertSupported()).rejects.toThrow('apt-get install xvfb');
    } finally {
      process.env.PATH = path;
      Fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('rejects an unknown display mode', () => {
    expect(
      () =>
        new Browser({ ...BrowserUtils.defaultBrowserEngine }, undefined, {
          displayMode: 'offscreen' as any,
        }),
    ).toThrow('displayMode must be one of headless, headed, virtual');
  });
});

function xvfbPids(): number[] {
  try {
    return execFileSync('pgrep', ['-x', 'Xvfb'], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean)
      .map(Number);
  } catch {
    return [];
  }
}

function findInPath(name: string): string | undefined {
  for (const dir of (process.env.PATH ?? '').split(Path.delimiter)) {
    if (dir && Fs.existsSync(Path.join(dir, name))) return Path.join(dir, name);
  }
  return undefined;
}

test('every concurrent display acquisition rejects when prerequisites fail', async () => {
  const spy = vi
    .spyOn(VirtualDisplay, 'assertSupported')
    .mockRejectedValue(new Error('unavailable'));
  try {
    const results = await Promise.allSettled([VirtualDisplay.acquire(), VirtualDisplay.acquire()]);
    expect(results.map(x => x.status)).toEqual(['rejected', 'rejected']);
  } finally {
    spy.mockRestore();
  }
});
