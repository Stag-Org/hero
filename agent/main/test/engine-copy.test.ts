import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import Browser from '../lib/Browser';
import ChromeEngine from '../lib/ChromeEngine';
import Pool from '../lib/Pool';

test('a ChromeEngine keeps instance-level settings without sharing mutable arguments', () => {
  const instance = new ChromeEngine((BrowserUtils.defaultBrowserEngine as ChromeEngine).source);
  instance.executablePath = 'configured-path';
  instance.launchArguments.push('--lang=fr');
  const browser = new Browser(instance);
  expect(browser.engine.executablePath).toBe('configured-path');
  expect(browser.engine.launchArguments).toContain('--lang=fr');
  expect(browser.engine.launchArguments).not.toBe(instance.launchArguments);
  expect(browser.engine).toBeInstanceOf(ChromeEngine);
});

test('two browsers built from a plain engine leave the caller and one another untouched', () => {
  const args = ['--lang=en'];
  const engine = {
    ...BrowserUtils.defaultBrowserEngine,
    launchArguments: args,
    env: { LANG: 'en' },
  };
  const first = new Browser(engine, undefined, { displayMode: 'headless' });
  const second = new Browser(engine, undefined, { displayMode: 'virtual' });
  expect(engine.launchArguments).toBe(args);
  expect(engine.userDataDir).toBeUndefined();
  expect(first.engine.isVirtualDisplay).toBe(false);
  expect(second.engine.isVirtualDisplay).toBe(true);
  expect(second.engine.launchArguments).not.toContain('--headless=new');
  first.engine.env!.LANG = 'fr';
  expect(second.engine.env?.LANG).toBe('en');
  expect(engine.env.LANG).toBe('en');
});

test('an engine supplied to the pool retains its class validator', async () => {
  class Checked extends ChromeEngine {
    #reason = 'unsupported host';
    public override async verifyLaunchable(): Promise<void> {
      throw new Error(this.#reason);
    }
  }
  const engine = new Checked((BrowserUtils.defaultBrowserEngine as ChromeEngine).source);
  const pool = new Pool({ defaultBrowserEngine: engine });
  try {
    const agent = pool.createAgent();
    const configured = agent.emulationProfile.browserEngine!;
    expect(configured).not.toBe(engine);
    expect(configured.launchArguments).not.toBe(engine.launchArguments);
    const browser = new Browser(configured);
    await expect(browser.engine.verifyLaunchable?.()).rejects.toThrow('unsupported host');
  } finally {
    await pool.close();
  }
});
