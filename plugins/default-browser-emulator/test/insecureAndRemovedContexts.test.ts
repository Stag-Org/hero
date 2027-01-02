import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser } from '@stag-org/unblocked-agent';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import Page from '@stag-org/unblocked-agent/lib/Page';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';
import DomOverridesBuilder from '../lib/DomOverridesBuilder';

const logger = TestLogger.forTest(module);
let browser: Browser;
let context: BrowserContext;
beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();
  context = await browser.newContext({ logger });
  Helpers.onClose(() => context.close().catch(), true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

// navigator.deviceMemory only exists in secure contexts (O12.24)
describe('the device memory script where there is no deviceMemory', () => {
  function build(type: 'page' | 'worker'): string {
    const builder = new DomOverridesBuilder();
    builder.add(
      InjectedScript.NAVIGATOR_DEVICE_MEMORY,
      {
        memory: 8,
        maxHeapSize: 1_234_000_000,
        heapSizeBuckets: [1_230_000_000],
        patchHeapSizeLimit: true,
        storageTib: 1,
      },
      true,
    );
    return builder.build(type).script;
  }
  // the emulator logs a script that failed
  const countLogs = `self.logs = [];
    console.log = (...args) => { logs.push(args.map(String).join(' ')); };`;

  async function openInsecurePage(): Promise<Page> {
    const page = await context.newPage();
    Helpers.onClose(() => page.close());
    await page.navigate('data:text/html,<body></body>');
    await page.mainFrame.waitForLoad();
    return page;
  }

  test('runs in a worker that is not a secure context', async () => {
    const source = `${countLogs}\n${build('worker')}
      postMessage({ isSecureContext, hasMemory: 'deviceMemory' in navigator, logs });`;
    const page = await openInsecurePage();
    const result = await page.evaluate(`new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([${JSON.stringify(source)}]));
      const worker = new Worker(url);
      worker.onmessage = message => resolve(message.data);
      worker.onerror = event => reject(new Error(event.message));
    })`);
    expect(result).toEqual({ isSecureContext: false, hasMemory: false, logs: [] });
  });

  test('sets the heap size limit in an https frame under an insecure page', async () => {
    const page = await openInsecurePage();
    const body = `<script>${countLogs}\n${build('page')}
      parent.postMessage({
        protocol: location.protocol,
        isSecureContext,
        logs,
        limit: console.memory.jsHeapSizeLimit,
      }, '*');</script>`;
    await page.setNetworkRequestInterceptor(async ({ requestId, request }) =>
      request.url.startsWith('https://')
        ? {
            requestId,
            responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: 'text/html' }],
            body: Buffer.from(body).toString('base64'),
          }
        : ({ requestId } as any),
    );
    const result = await page.evaluate<any>(`new Promise(resolve => {
      addEventListener('message', event => resolve(event.data));
      const frame = document.createElement('iframe');
      frame.src = 'https://frame.example/';
      document.body.append(frame);
    })`);
    expect(result).toMatchObject({ protocol: 'https:', isSecureContext: false, logs: [] });
    expect([1_230_000_000, 1_234_000_000]).toContain(result.limit);
  });
});

// Chrome answers 0 for the screen of a frame that left its page (O12.77)
test('the screen of a removed frame reports what Chrome reports', async () => {
  const keys = ['width', 'height', 'availWidth', 'availHeight', 'availTop', 'availLeft']
    .concat('colorDepth', 'pixelDepth')
    .map(x => `'${x}'`);
  const readScreens = `(() => {
    const read = (screen, getters = screen) => Object.fromEntries([${keys}].map(key => [
      key,
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(getters), key).get.call(screen),
    ]));
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameScreen = frame.contentWindow.screen;
    const attached = read(frameScreen);
    frame.remove();
    return {
      attached,
      page: read(screen),
      removed: read(frameScreen),
      removedWithPageGetters: read(frameScreen, screen),
      pageWithRemovedGetters: read(screen, frameScreen),
    };
  })()`;
  const open = async (script?: string): Promise<any> => {
    const page = await context.newPage();
    Helpers.onClose(() => page.close());
    if (script) await page.addNewDocumentScript(script, false);
    await page.navigate('data:text/html,<body></body>');
    await page.mainFrame.waitForLoad();
    return page.evaluate(readScreens);
  };
  const native = await open();
  const builder = new DomOverridesBuilder();
  builder.add(InjectedScript.WINDOW_SCREEN, {
    unAvailHeight: 70,
    unAvailWidth: 10,
    availTop: 30,
    availLeft: 5,
    colorDepth: 30,
  });
  const emulated = await open(builder.build('page').script);

  expect(emulated.removed).toEqual(native.removed);
  expect(emulated.removedWithPageGetters).toEqual(native.removed);
  expect(emulated.page).toMatchObject({
    availHeight: emulated.page.height - 70,
    availWidth: emulated.page.width - 10,
    availTop: 30,
    availLeft: 5,
    colorDepth: 30,
  });
  expect(emulated.attached).toEqual(emulated.page);
  expect(emulated.pageWithRemovedGetters).toEqual(emulated.page);
});
