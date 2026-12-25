import * as Fs from 'fs';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import BrowserEmulator, { defaultBrowserEngine } from '../index';
import { emulatorDataDir } from '../paths';
import FontSets from '../lib/fonts/FontSets';
import { macLookalikes, windowsLookalikes } from '../lib/fonts/lookalikeFonts';
import { showsHostFontsForOtherSystem } from '../lib/helpers/configureFontSet';

let koaServer: ITestKoaServer;
let pool: Pool;

const logger = TestLogger.forTest(module);
const chromeMajor = Number(defaultBrowserEngine!.version.major);
// pinned to the default Chrome: a selector without a version picks any installed one
const chrome = `chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1}`;

beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  koaServer = await Helpers.runKoaServer();
  koaServer.get('/fonts', ctx => {
    ctx.body = '<html><body></body></html>';
  });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

// the fonts a page finds by measuring text, as DoubleAgent's font check and fingerprinting scripts do: a font is there
// when text in it measures differently from each generic family
async function findFonts(userAgentSelector: string, fonts: string[]): Promise<string[]> {
  const agent = pool.createAgent({ logger, customEmulatorConfig: { userAgentSelector } });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(`${koaServer.baseUrl}/fonts`);
  await page.waitForLoad('AllContentLoaded');
  return await page.evaluate<string[]>(`(() => {
    const baseFonts = ['monospace', 'sans-serif', 'serif'];
    function span(fontFamily) {
      const s = document.createElement('span');
      s.style.position = 'absolute';
      s.style.left = '-9999px';
      s.style.fontSize = '72px';
      s.style.fontFamily = fontFamily;
      s.textContent = 'mmmmmmmmmmlli';
      return s;
    }
    const width = {};
    const height = {};
    for (const base of baseFonts) {
      const s = span(base);
      document.body.appendChild(s);
      width[base] = s.offsetWidth;
      height[base] = s.offsetHeight;
      s.remove();
    }
    return ${JSON.stringify(fonts)}.filter(font => {
      const spans = baseFonts.map(base => span("'" + font + "'," + base));
      spans.forEach(s => document.body.appendChild(s));
      const found = baseFonts.some(
        (base, i) => spans[i].offsetWidth !== width[base] || spans[i].offsetHeight !== height[base],
      );
      spans.forEach(s => s.remove());
      return found;
    });
  })()`);
}

function profiledFonts(osDir: string): string[] {
  const path = `${emulatorDataDir}/as-chrome-${chromeMajor}-0/${osDir}/browser-fonts.json`;
  return JSON.parse(Fs.readFileSync(path, 'utf8')).fonts;
}

describe('hosts that show their own fonts (#345)', () => {
  it('names a macOS or Windows host claiming another system, and only that', () => {
    expect(showsHostFontsForOtherSystem('darwin', 'windows')).toBe(true);
    expect(showsHostFontsForOtherSystem('darwin', 'mac-os')).toBe(false);
    expect(showsHostFontsForOtherSystem('win32', 'mac-os')).toBe(true);
    expect(showsHostFontsForOtherSystem('win32', 'windows')).toBe(false);
    expect(showsHostFontsForOtherSystem('linux', 'windows')).toBe(false);
    expect(showsHostFontsForOtherSystem('linux', 'mac-os')).toBe(false);
  });
});

const describeOnLinux = process.platform === 'linux' ? describe : describe.skip;

describeOnLinux('fonts of the claimed system (#265)', () => {
  // fonts a Linux host has, and look-alikes under their own names: none may show
  const hostFonts = [
    'DejaVu Sans',
    'Liberation Sans',
    'Liberation Serif',
    'Noto Sans',
    'Nimbus Sans',
    'Carlito',
    'Open Sans',
    'TeX Gyre Heros',
    'Ubuntu',
    'FreeSans',
  ];

  it.each([
    ['macOS 15', `~ ${chrome} & mac = 15`, 'as-mac-os-15', windowsLookalikes],
    ['Windows 11', `~ ${chrome} & windows = 11`, 'as-windows-11', macLookalikes],
  ])(
    'shows exactly the fonts real Chrome shows on %s',
    async (_name, selector, osDir, otherSystem) => {
      const expected = profiledFonts(osDir);
      // eg Calibri under a macOS profile, or Helvetica Neue under a Windows one
      const otherSystemOnly = Object.keys(otherSystem).filter(
        x => !expected.some(y => y.toLowerCase() === x.toLowerCase()),
      );
      const found = await findFonts(selector, [...expected, ...otherSystemOnly, ...hostFonts]);
      expect(found.sort()).toEqual([...expected].sort());
    },
  );

  it('uses a separate Chrome for each claimed system', async () => {
    const mac = pool.createAgent({
      logger,
      customEmulatorConfig: { userAgentSelector: `~ ${chrome} & mac = 15` },
    });
    const windows = pool.createAgent({
      logger,
      customEmulatorConfig: { userAgentSelector: `~ ${chrome} & windows = 11` },
    });
    Helpers.needsClosing.push(mac, windows);
    await Promise.all([mac.open(), windows.open()]);
    expect(mac.browserContext!.browser.id).not.toBe(windows.browserContext!.browser.id);
    expect(mac.browserContext!.browser.engine.env?.FONTCONFIG_FILE).toContain(FontSets.baseDir);
  });
});
