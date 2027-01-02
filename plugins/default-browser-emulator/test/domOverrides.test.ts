import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser } from '@stag-org/unblocked-agent';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import BrowserEmulator, { defaultConfig } from '../index';
import DataLoader from '../lib/DataLoader';
import DomOverridesBuilder from '../lib/DomOverridesBuilder';
import loadDomOverrides from '../lib/loadDomOverrides';

// How plugins' own scripts (addDomOverride) and configured arguments reach the page
const logger = TestLogger.forTest(module);
const allDisabled = Object.fromEntries(Object.keys(defaultConfig).map(key => [key, false]));
let browser: Browser;
let context: BrowserContext;
let baseUrl: string;
beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();
  context = await browser.newContext({ logger });
  Helpers.onClose(() => context.close().catch(), true);
  const httpServer = await Helpers.runKoaServer(true);
  httpServer.get('/', ctx => {
    ctx.body = '<html><body></body></html>';
  });
  baseUrl = httpServer.baseUrl;
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function evaluateWith<T>(builder: DomOverridesBuilder, expression: string): Promise<T> {
  const page = await context.newPage();
  Helpers.onClose(() => page.close());
  await page.addNewDocumentScript(builder.build('page').script, false);
  await page.navigate(baseUrl);
  await page.mainFrame.waitForLoad();
  return await page.evaluate<T>(expression);
}

test('a script without a main() function keeps what earlier scripts stored', async () => {
  const builder = new DomOverridesBuilder();
  builder.addPageScript(
    'function main({ utils }) { utils.getSharedStorage().runBeforeScriptExecution = () => 1; }',
    {},
  );
  builder.addPageScript('self.myFlag = args.flag;', { flag: 5 });
  const readings = await evaluateWith(
    builder,
    // how the agent finds the pending worker polyfill (lib/setWorkerDomOverrides.ts)
    `[self.myFlag, typeof Function.prototype.toString('${builder.hiddenKey}')?.runBeforeScriptExecution]`,
  );
  expect(readings).toEqual([5, 'function']);
});

test('arguments can hold a source map comment', async () => {
  const builder = new DomOverridesBuilder();
  const source = 'foo();\n//# sourceMappingURL=foo.js.map';
  builder.addPageScript(
    `function main({ args }) { self.mySource = args.source; }\n//# sourceMappingURL=mine.js.map`,
    { source },
  );
  expect(await evaluateWith(builder, 'self.mySource')).toBe(source);
  // the script's own is left out, because Chrome can't load the file
  expect(builder.build('page').script).not.toContain('mine.js.map');
});

test('each script calls its own callback when they share an arguments object', () => {
  const builder = new DomOverridesBuilder();
  const args = { limit: 5 };
  const onA = (): void => undefined;
  const onB = (): void => undefined;
  builder.addPageScript('function main() {}', args, onA);
  builder.addPageScript('function main() {}', args, onB);
  expect(builder.build('page').callbacks).toEqual([
    { name: 'injectedCallback0', fn: onA },
    { name: 'injectedCallback1', fn: onB },
  ]);
  expect(args).toEqual({ limit: 5 });
});

test('configured media arguments are used without recorded answers', () => {
  const emulator = new BrowserEmulator({ logger, options: {} });
  emulator.configure(emulator.emulationProfile);
  const data = new DataLoader().as(emulator.emulationProfile.userAgentOption);
  const withoutCodecs = Object.create(data, { codecs: { value: {} } });
  const load = (config: object): string =>
    loadDomOverrides(
      { ...allDisabled, ...config } as any,
      emulator.emulationProfile,
      withoutCodecs,
      null,
    ).build('page').script;

  const script = load({
    mediaCapabilities: {
      decoding: {},
      webRtcEncoding: {},
      webCodecs: { MyDecoder: { h264: true } },
    },
    mediaTypes: { playable: { 'video/my-type': 'maybe' }, recordable: [] },
    'RTCRtpSender.getCapabilities': { audioCodecs: [{ mimeType: 'audio/mine' }], videoCodecs: [] },
  });
  expect(script).toContain('MyDecoder');
  expect(script).toContain('video/my-type');
  expect(script).toContain('audio/mine');

  const scriptWhenOn = load({
    mediaCapabilities: true,
    mediaTypes: true,
    'RTCRtpSender.getCapabilities': true,
  });
  expect(scriptWhenOn).not.toMatch(/newDocumentScript_(media|RTCRtp)/);
});
