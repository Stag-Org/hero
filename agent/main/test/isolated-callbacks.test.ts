import { browserEngineOptions } from '@stag-org/unblocked-agent-testing/browserUtils';
import { TestLogger } from '@stag-org/unblocked-agent-testing/index';
import { Browser, BrowserContext, Page } from '../index';
import { TestServer } from './server';

// #41: callbacks from scripts in the isolated world arrive over a DevTools binding
describe('Isolated world callbacks', () => {
  let server: TestServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let received: string[];

  beforeAll(async () => {
    server = await TestServer.create(0);
    browser = new Browser(browserEngineOptions, {
      onNewBrowser(b) {
        b.engine.launchArguments.push('--site-per-process', '--host-rules=MAP * 127.0.0.1');
      },
    });
    await browser.launch();
    context = await browser.newContext({ logger: TestLogger.forTest(module) });
  });

  beforeEach(async () => {
    page = await context.newPage();
    received = [];
    page.on('page-callback-triggered', event => {
      if (event.name === 'ping') received.push(event.payload);
    });
    await page.addNewDocumentScript(`callback('ping', location.href)`, true, { ping: null });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await page.close().catch(() => null);
  });

  afterAll(async () => {
    await context.close().catch(() => null);
    await browser.close();
    await server.stop();
  });

  it('delivers callbacks from each new renderer process', async () => {
    const urls = ['one', 'two', 'three', 'four'].map(
      x => `http://${x}.test:${new URL(server.baseUrl).port}/empty.html`,
    );
    for (const url of urls) {
      received.length = 0;
      await page.goto(url);
      await vi.waitFor(() => expect(received).toEqual([url]), 5e3);
    }
  });

  it('installs the binding again after an attempt fails', async () => {
    const session = page.devtoolsSession;
    const send = session.send.bind(session) as (...args: unknown[]) => Promise<any>;
    let isFailing = true;
    vi.spyOn(session, 'send').mockImplementation((async (...args: unknown[]) => {
      if (isFailing && args[0] === 'Runtime.addBinding') throw new Error('Timed out');
      return send(...args);
    }) as any);
    await page.goto(server.emptyPage);
    await page.waitForLoad('AllContentLoaded');
    const callbacks = (page.framesManager as any).isolatedCallbacks;
    await callbacks.install(page.mainFrame);
    expect(received).toEqual([]);

    isFailing = false;
    await callbacks.install(page.mainFrame);
    await vi.waitFor(() => expect(received).toEqual([server.emptyPage]), 5e3);
  });
});
