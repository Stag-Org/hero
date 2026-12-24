import { BrowserUtils, TestLogger, Helpers } from '@stag-org/unblocked-agent-testing/index';
import * as Fs from 'fs';
// the module itself, not an esModuleInterop copy, so the spy below is what BrowserProcess reads
import Os = require('os');
import * as Path from 'path';
import { Browser } from '../index';
import BrowserLaunchError from '../errors/BrowserLaunchError';

afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);
beforeEach(async () => {
  TestLogger.testNumber += 1;
});

describe('launchProcess', () => {
  it('should reject all promises when browser is closed', async () => {
    const browserEngine = { ...BrowserUtils.defaultBrowserEngine };
    const browser = new Browser(browserEngine);
    Helpers.needsClosing.push(browser);
    await browser.launch();
    const logger = TestLogger.forTest(module);
    const context = await browser.newContext({ logger });
    const page = await context.newPage();
    let error: Error | null = null;
    const neverResolves = page.evaluate(`new Promise(r => {})`).catch(e => (error = e));
    await page.evaluate(`new Promise(f => setTimeout(f, 0))`);
    await browser.close();
    await neverResolves;
    expect(error!.message).toContain('Cancel Pending Promise');
  });

  it('should reject if executable path is invalid', async () => {
    const browserEngine = { ...BrowserUtils.defaultBrowserEngine };
    browserEngine.executablePath = 'random-invalid-path';
    const browser = new Browser(browserEngine);
    Helpers.needsClosing.push(browser);
    await expect(browser.launch()).rejects.toThrow('Failed to launch');
  });

  it('tells a root user to set ULX_NO_CHROME_SANDBOX where Core runs', () => {
    // Windows has no user ids (process.geteuid), and no root user to warn
    if (!process.geteuid) return;
    const platform = jest.spyOn(Os, 'platform').mockReturnValue('linux');
    const geteuid = jest.spyOn(process, 'geteuid').mockReturnValue(0);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => null);
    try {
      const browser = new Browser(
        { ...BrowserUtils.defaultBrowserEngine, launchArguments: [] },
        undefined,
        { noChromeSandbox: false },
      );
      expect(browser.engine.launchArguments).toContain('--no-sandbox');
      const warnings = warn.mock.calls.map(x => String(x[0])).join('\n');
      expect(warnings).toContain('set ULX_NO_CHROME_SANDBOX=true where Core runs');
      expect(warnings).not.toContain('noChromeSandbox');
    } finally {
      platform.mockRestore();
      geteuid.mockRestore();
      warn.mockRestore();
    }
  });

  it('should be callable twice', async () => {
    const browser = new Browser(BrowserUtils.browserEngineOptions);
    Helpers.needsClosing.push(browser);
    await browser.launch();
    await Promise.all([browser.close(), browser.close()]);
    await expect(browser.close()).resolves.toBe(undefined);
  });

  it('should reject if Chrome exits while a child process keeps the DevTools pipe open', async () => {
    if (Os.platform() !== 'linux') return;
    // Stands in for a Chrome that exits during launch while one of its own child processes still
    // holds the DevTools pipe, so the pipe doesn't close when Chrome exits.
    const executablePath = Path.join(Os.tmpdir(), `hero-exiting-chrome-${process.pid}.sh`);
    Fs.writeFileSync(executablePath, '#!/bin/sh\nsleep 2 &\nsleep 0.2\nexit 1\n', { mode: 0o755 });
    try {
      const browser = new Browser({
        ...BrowserUtils.defaultBrowserEngine,
        executablePath,
        launchArguments: [],
      });
      Helpers.needsClosing.push(browser);
      const error = await browser.launch().catch(e => e);
      expect(error).toBeInstanceOf(BrowserLaunchError);
      expect(error.message).toContain('exit code: 1');
    } finally {
      Fs.unlinkSync(executablePath);
    }
  });

  it('should throw a friendly error if its headed and there is no xserver on linux running', async () => {
    if (Os.platform() !== 'linux') return;
    process.env.REMOTE = undefined;
    const browser = new Browser(
      { ...BrowserUtils.browserEngineOptions, launchArguments: [] },
      {},
      { showChrome: true },
    );
    Helpers.needsClosing.push(browser);
    const error = await browser.launch().catch(e => e);
    expect(error).toBeInstanceOf(BrowserLaunchError);
    if (browser.majorVersion > 97) {
      expect(error.stack).toMatch(
        /Looks like you launched Headed Chrome without an XServer running./,
      );
      expect(error.stack).toMatch(/xvfb-run/);
    }
  });
});
