import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import Core, { Session } from '../index';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';

let koaServer: ITestKoaServer;
let extensionDir: string;

// Chrome added Extensions.loadUnpacked's enableInIncognito in 146; older Chrome (the weekly 130 and 135 runs)
// refuses sessions with extensions instead
const supportsExtensions = Number(defaultBrowserEngine!.version.major) >= 146;
const describeWithExtensions = supportsExtensions ? describe : describe.skip;
const describeWithoutExtensions = supportsExtensions ? describe.skip : describe;
// sessions claiming different systems get different browsers (each has its own fonts, #265), so the
// sessions that should share a browser claim the same one
const chromeMajor = Number(defaultBrowserEngine!.version.major);
const sameSystem = `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & mac = 15`;

function writeExtension(dir: string, name: string): string {
  const path = Path.join(dir, name);
  Fs.mkdirSync(path, { recursive: true });
  Fs.writeFileSync(
    Path.join(path, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: `Hero test ${name}`,
      version: '1.0',
      background: { service_worker: 'background.js' },
      content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'], run_at: 'document_end' }],
    }),
  );
  Fs.writeFileSync(Path.join(path, 'background.js'), 'self.started = true;');
  // content scripts run in the extension's own world, but share the DOM with the page
  Fs.writeFileSync(
    Path.join(path, 'content.js'),
    `document.documentElement.setAttribute('data-${name}', 'ran');`,
  );
  return path;
}

async function readAttribute(hero: Hero, name: string): Promise<string | null> {
  for (let i = 0; i < 50; i += 1) {
    const value = await hero.document.documentElement.getAttribute(`data-${name}`);
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return null;
}

async function getBrowserId(hero: Hero): Promise<string> {
  const session = Session.get(await hero.sessionId);
  return session!.browserContext!.browser.id;
}

beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
  koaServer.get('/extension-page', ctx => {
    ctx.body = '<html><body><h1>Extensions</h1></body></html>';
  });
  extensionDir = Path.join(Path.resolve(Core.dataDir!), 'extensions-test');
  Fs.rmSync(extensionDir, { recursive: true, force: true });
  writeExtension(extensionDir, 'ext-one');
});
afterAll(async () => {
  Fs.rmSync(extensionDir, { recursive: true, force: true });
  await Helpers.afterAll();
});
afterEach(Helpers.afterEach);

describeWithExtensions('on Chrome 146 and newer', () => {
  test('runs an unpacked extension in the session and keeps its pages out of the tabs', async () => {
    const hero = new Hero({
      extensions: [Path.join(extensionDir, 'ext-one')],
      userAgent: sameSystem,
    });
    Helpers.needsClosing.push(hero);
    await hero.goto(`${koaServer.baseUrl}/extension-page`);
    await hero.waitForPaintingStable();
    expect(await readAttribute(hero, 'ext-one')).toBe('ran');

    const session = Session.get(await hero.sessionId);
    const browser = session!.browserContext!.browser;
    expect(Object.keys(browser.extensionIdsByPath)).toHaveLength(1);
    expect(await hero.tabs).toHaveLength(1);

    // a relative path is resolved against Core's dataDir, and gets the same browser
    const hero2 = new Hero({ extensions: ['extensions-test/ext-one'], userAgent: sameSystem });
    Helpers.needsClosing.push(hero2);
    await hero2.goto(`${koaServer.baseUrl}/extension-page`);
    expect(await readAttribute(hero2, 'ext-one')).toBe('ran');
    expect(await getBrowserId(hero2)).toBe(browser.id);
  });

  test('does not share a browser with sessions that load other extensions', async () => {
    const withExtension = new Hero({ extensions: [Path.join(extensionDir, 'ext-one')] });
    Helpers.needsClosing.push(withExtension);
    const without = new Hero();
    Helpers.needsClosing.push(without);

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
    const hero = new Hero({ extensions: [Path.join(extensionDir, 'ext-one')] });
    Helpers.needsClosing.push(hero);
    await expect(hero.sessionId).rejects.toThrow('Unpacked extensions need Chrome 146 or newer');
  });
});

test('fails session creation for a folder outside the dataDir or without a manifest', async () => {
  const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-ext-'));
  writeExtension(outside, 'ext-outside');
  try {
    const hero = new Hero({ extensions: [Path.join(outside, 'ext-outside')] });
    Helpers.needsClosing.push(hero);
    await expect(hero.sessionId).rejects.toThrow('allowExtensionsOutsideDataDir');

    // a symlink inside the dataDir doesn't get around it
    const link = Path.join(extensionDir, 'linked');
    Fs.symlinkSync(
      Path.join(outside, 'ext-outside'),
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const linked = new Hero({ extensions: [link] });
    Helpers.needsClosing.push(linked);
    await expect(linked.sessionId).rejects.toThrow('allowExtensionsOutsideDataDir');

    const noManifest = Path.join(extensionDir, 'no-manifest');
    Fs.mkdirSync(noManifest, { recursive: true });
    const missing = new Hero({ extensions: [noManifest] });
    Helpers.needsClosing.push(missing);
    await expect(missing.sessionId).rejects.toThrow('has no manifest.json');
  } finally {
    Fs.rmSync(outside, { recursive: true, force: true });
  }
});
