import { browserEngineOptions } from '@stag-org/unblocked-agent-testing/browserUtils';
import { TestLogger } from '@stag-org/unblocked-agent-testing/index';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import { IBrowserContextHooks } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import { Browser, BrowserContext, Page } from '../index';
import { attachFrame } from './_pageTestUtils';
import { TestServer } from './server';

// Scripts in the page's own world still report over the console (#41)
describe('Main world callbacks', () => {
  let server: TestServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let received: [name: string, payload: string, frameId: number][];

  beforeAll(async () => {
    server = await TestServer.create(0);
    browser = new Browser(browserEngineOptions, {
      onNewBrowser(b) {
        b.engine.launchArguments.push('--site-per-process', '--host-rules=MAP * 127.0.0.1');
      },
    });
    await browser.launch();
  });

  beforeEach(() => {
    received = [];
  });

  afterEach(async () => {
    await context.close().catch(() => null);
  });

  afterAll(async () => {
    await browser.close();
    await server.stop();
  });

  // no secret key by default, like the context Core opens for replays (getUtilityContext)
  async function openPage(secretKey?: string, hooks?: IBrowserContextHooks): Promise<void> {
    context = await browser.newContext({
      logger: TestLogger.forTest(module),
      secretKey,
      hooks: hooks as any,
    });
    page = await context.newPage({ installJsPathIntoDefaultContext: true });
    page.on('page-callback-triggered', event => {
      received.push([event.name, event.payload, event.frameId]);
    });
  }

  function paintEventsOf(frame: IFrame): string[] {
    return received
      .filter(([name, , frameId]) => name === 'onPaintEvent' && frameId === frame.frameId)
      .map(([, payload]) => JSON.parse(payload))
      .filter(x => x.url === frame.url)
      .map(x => x.event);
  }

  it('arrive in a context created without a secret key', async () => {
    await openPage();
    await page.goto(server.emptyPage);
    await vi.waitFor(
      () => expect(paintEventsOf(page.mainFrame)).toContain('AllContentLoaded'),
      5e3,
    );
  });

  it('arrive in a page that mocks its network without logging it', async () => {
    await openPage();
    // what MirrorPage does
    await page.setNetworkRequestInterceptor(async () => undefined as any, true);
    await page.navigate(server.emptyPage);
    await vi.waitFor(
      () => expect(paintEventsOf(page.mainFrame)).toContain('AllContentLoaded'),
      5e3,
    );
  });

  it('arrive from an out-of-process iframe', async () => {
    const pings: string[] = [];
    await openPage('abcdefghijklmnopqrstu', {
      async onNewFrameProcess(iframe) {
        await iframe.page!.addNewDocumentScript(
          `callback('ping', location.href); console.log('from the iframe');`,
          false,
          { ping: payload => void pings.push(payload) },
          iframe.devtoolsSession,
        );
      },
    });
    const messages: string[] = [];
    page.on('console', event => messages.push(event.message));
    await page.relayConsoleMessages();
    await page.goto(server.emptyPage);
    const url = `${server.crossProcessBaseUrl}/empty.html`;
    const navigated = page.waitOn('frame-navigated', event => event.frame.url === url);
    await attachFrame(page, 'child', url);
    const { frame } = await navigated;
    expect((frame as any).isOopif()).toBe(true);
    await vi.waitFor(() => {
      expect(pings).toEqual([url]);
      expect(paintEventsOf(frame)).toContain('AllContentLoaded');
    }, 5e3);
    // only the callbacks: the page's console event covers its own process, as before
    expect(messages).toEqual([]);
  });
});
