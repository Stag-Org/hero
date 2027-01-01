import Frame from '../lib/Frame';
import sizeOf from 'image-size';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import { browserEngineOptions, PageHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { TestServer } from './server';
import { Browser } from '../index';
import { setContent } from './_pageTestUtils';
import Page from '../lib/Page';
import BrowserContext from '../lib/BrowserContext';
import DevtoolsSession from '../lib/DevtoolsSession';

async function waitFor(check: () => boolean, timeoutMs = 5e3): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for callbacks');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

describe('Pages', () => {
  let server: TestServer;
  let page: Page;
  let browser: Browser;
  let context: BrowserContext;
  const needsClosing: { close(): Promise<void> }[] = [];

  beforeAll(async () => {
    const hooks = new PageHooks();
    server = await TestServer.create(0);
    browser = new Browser(browserEngineOptions, hooks);
    await browser.launch();
    const logger = TestLogger.forTest(module);
    context = await browser.newContext({ logger });
    context.hooks = hooks;
  });

  afterEach(async () => {
    await page.close();
    for (const close of needsClosing) {
      await close.close();
    }
    needsClosing.length = 0;
  });

  beforeEach(async () => {
    TestLogger.testNumber += 1;
    page = await context.newPage();
    server.reset();
  });

  afterAll(async () => {
    await server.stop();
    await context.close();
    await browser.close();
  });

  describe('basic', () => {
    it('evaluates in the isolated world when asked to (#177)', async () => {
      await page.goto(server.emptyPage);
      await page.evaluate('window.pageOnly = 1');
      expect(await page.evaluate('typeof window.pageOnly')).toBe('number');
      expect(
        await page.evaluate('typeof window.pageOnly', { isolateFromWebPageEnvironment: true }),
      ).toBe('undefined');
      // the name Page.evaluate used to take, which Frame.evaluate never read
      expect(
        await page.evaluate('typeof window.pageOnly', { isolatedFromWebPageEnvironment: true }),
      ).toBe('undefined');
    });

    it('should reject all promises when page is closed', async () => {
      const newPage = await context.newPage();
      let error: Error | null = null;
      await Promise.all([
        newPage.evaluate(`new Promise(r => {})`).catch(e => (error = e)),
        newPage.close(),
      ]);
      expect(error!.message).toContain('Cancel Pending');
    });

    it('should run beforeunload', async () => {
      // the handler sends a beacon, which still goes out while the page closes
      const beacon = server.waitForRequest('/beforeunload-beacon');
      await page.goto(server.url('beforeunload.html'));
      // We have to interact with a page so that 'beforeunload' handlers
      // fire.
      await page.click('div');
      await page.close();

      await expect(beacon).resolves.toBeTruthy();
    });

    it('page.close should set the page close state', async () => {
      const newPage = await context.newPage();
      expect(newPage.isClosed).toBe(false);
      await newPage.close();
      expect(newPage.isClosed).toBe(true);
    });

    it('page.close should be callable twice', async () => {
      const newPage = await context.newPage();
      await Promise.all([newPage.close(), newPage.close()]);
      await expect(newPage.close()).resolves.not.toBeTruthy();
    });

    it('page.url should work', async () => {
      expect(page.mainFrame.url).toBe('about:blank');
      await page.goto(server.emptyPage);
      expect(page.mainFrame.url).toBe(server.emptyPage);
    });

    it('page.url should include hashes', async () => {
      await page.goto(`${server.emptyPage}#hash`);
      expect(page.mainFrame.url).toBe(`${server.emptyPage}#hash`);

      await Promise.all([
        page.evaluate(`window.location.hash = 'dynamic';`),
        page.mainFrame.waitOn('frame-navigated', event => {
          return event.navigatedInDocument === true;
        }),
      ]);
      expect(page.mainFrame.url).toBe(`${server.emptyPage}#dynamic`);
    });
    it('page.close should work with window.close', async () => {
      const newPagePromise = new Promise<Page>(resolve => {
        page.popupInitializeFn = async page1 => {
          resolve(page1);
        };
      });
      // Chrome blocks window.open without a user gesture, as any browser does, so open the popup with a click
      await page.goto(server.emptyPage);
      await setContent(
        page,
        `<button onclick="window.newPage = window.open('about:blank')">open</button>`,
      );
      await page.click('button');
      const newPage = await newPagePromise;
      const closedPromise = newPage.waitOn('close');
      await page.evaluate(`window.newPage.close()`);
      await expect(closedPromise).resolves.toBe(undefined);
    });

    it('page.close should work with page.close', async () => {
      const newPage = await context.newPage();
      const closedPromise = newPage.waitOn('close');
      await newPage.close();
      await expect(closedPromise).resolves.toBe(undefined);
    });

    it('should think that it is focused by default', async () => {
      expect(await page.evaluate('document.hasFocus()')).toBe(true);
    });

    it('should think that all pages are focused', async () => {
      const page2 = await context.newPage();
      needsClosing.push(page2);
      expect(await page.evaluate('document.hasFocus()')).toBe(true);
      expect(await page2.evaluate('document.hasFocus()')).toBe(true);
      await page2.close();
    });
  });

  describe('addNewDocumentScript', () => {
    it('runs a pending script once on the document already loaded at attachment', async () => {
      await page.goto(server.emptyPage);
      const original = page.mainFrame;
      const attached = new Frame(
        page.framesManager,
        {
          id: original.id,
          loaderId: original.activeLoaderId!,
          url: server.emptyPage,
        } as any,
        original.devtoolsSession,
        page.logger,
        () => true,
        null,
      );
      page.framesManager.pendingNewDocumentScripts.push({
        script: 'window.replays = (window.replays || 0) + 1',
        isolated: false,
        identifier: 'pending',
        session: original.devtoolsSession,
      });
      await attached.runPendingNewDocumentScripts();
      await attached.runPendingNewDocumentScripts();
      expect(await page.evaluate('window.replays')).toBe(1);
    });

    it('does not evaluate a removed script on the initial blank document', async () => {
      const removed = await page.addNewDocumentScript('window.dropped = 1', false);
      await page.addNewDocumentScript('window.kept = 2', false);
      await page.removeDocumentScript(removed.identifier);
      expect(await page.evaluate('typeof window.dropped')).toBe('undefined');
      expect(await page.evaluate('window.kept')).toBe(2);
    });

    it('should evaluate before anything else on the page', async () => {
      await page.addNewDocumentScript(`window.injected = 123;`, false);
      await page.goto(server.url('tamperable.html'));
      await page.mainFrame.waitForLoad({ loadStatus: 'DomContentLoaded' });
      expect(await page.evaluate('window.result')).toBe(123);
    });

    it('should support multiple scripts', async () => {
      await page.addNewDocumentScript(`window.script1 = 1;`, false);
      await page.addNewDocumentScript(`window.script2 = 2;`, false);
      await page.goto(server.url('tamperable.html'));
      await page.mainFrame.waitForLoad({ loadStatus: 'DomContentLoaded' });
      expect(await page.evaluate('window.script1')).toBe(1);
      expect(await page.evaluate('window.script2')).toBe(2);
    });

    it('should work with CSP', async () => {
      server.setCSP('/empty.html', `script-src ${server.baseUrl}`);
      await page.addNewDocumentScript(`window.injected = 123;`, false);
      await page.goto(server.emptyPage);
      await page.mainFrame.waitForLoad({ loadStatus: 'DomContentLoaded' });
      expect(await page.evaluate('window.injected')).toBe(123);
    });

    it('should work after a cross origin navigation', async () => {
      await page.goto(server.crossProcessBaseUrl);
      await page.addNewDocumentScript(`window.injected = 123;`, false);

      await page.goto(server.url('tamperable.html'));
      await page.mainFrame.waitForLoad({ loadStatus: 'DomContentLoaded' });
      expect(await page.evaluate('window.result')).toBe(123);
    });
  });

  describe('new document script callbacks (#41)', () => {
    function trackCallbacks(name: string): { calls: { payload: string; frameId: number }[] } {
      const result = { calls: [] as { payload: string; frameId: number }[] };
      page.on('page-callback-triggered', event => {
        if (event.name === name)
          result.calls.push({ payload: event.payload, frameId: event.frameId });
      });
      return result;
    }

    it('delivers isolated-world callbacks without the console or a page-visible binding', async () => {
      const sendSpy = vi.spyOn(DevtoolsSession.prototype, 'send');
      try {
        const tracked = trackCallbacks('isolatedPing');
        await page.addNewDocumentScript(`callback('isolatedPing', location.pathname)`, true, {
          isolatedPing: null,
        });
        await page.goto(server.url('tamperable.html'));
        await page.mainFrame.waitForLoad({ loadStatus: 'DomContentLoaded' });
        await waitFor(() => tracked.calls.length >= 1);
        expect(tracked.calls).toEqual([
          { payload: '/tamperable.html', frameId: page.mainFrame.frameId },
        ]);

        await page.goto(server.url('empty.html'));
        await page.mainFrame.waitForLoad({ loadStatus: 'DomContentLoaded' });
        await waitFor(() => tracked.calls.length >= 2);
        expect(tracked.calls[1]).toEqual({
          payload: '/empty.html',
          frameId: page.mainFrame.frameId,
        });

        const bindingName = (page.framesManager as any).isolatedCallbacks.bindingName;
        expect(await page.evaluate(`typeof window[${JSON.stringify(bindingName)}]`)).toBe(
          'undefined',
        );
        const commands = sendSpy.mock.calls.map(x => x[0]);
        expect(commands).not.toContain('Console.enable');
        expect(commands).not.toContain('Runtime.enable');
      } finally {
        sendSpy.mockRestore();
      }
    });

    it('delivers isolated-world callbacks from child frames', async () => {
      const tracked = trackCallbacks('framePing');
      await page.addNewDocumentScript(`callback('framePing', location.pathname)`, true, {
        framePing: null,
      });
      await page.goto(server.url('frames/one-frame.html'));
      await page.mainFrame.waitForLoad({ loadStatus: 'AllContentLoaded' });
      await waitFor(() => tracked.calls.length >= 2);
      const child = page.frames.find(
        x => x.parentId === page.mainFrame.id && x.url!.endsWith('frame.html'),
      );
      expect(tracked.calls).toEqual(
        expect.arrayContaining([
          { payload: '/frames/one-frame.html', frameId: page.mainFrame.frameId },
          { payload: '/frames/frame.html', frameId: child!.frameId },
        ]),
      );
      const { bindingName, queueName } = (page.framesManager as any).isolatedCallbacks;
      for (const frame of [page.mainFrame, child]) {
        const visible = await frame!.evaluate(
          `[typeof window[${JSON.stringify(bindingName)}], typeof window[${JSON.stringify(queueName)}]]`,
        );
        expect(visible).toEqual(['undefined', 'undefined']);
      }
    });

    it('still delivers main-world callbacks', async () => {
      // the console channel matches messages on the context's secret key, which Agent always sets
      const keyedContext = await browser.newContext({
        logger: TestLogger.forTest(module),
        secretKey: 'abcdefghijklmnopqrstu',
      });
      needsClosing.push(keyedContext);
      keyedContext.hooks = context.hooks;
      const keyedPage = await keyedContext.newPage();
      const calls: { payload: string; frameId: number }[] = [];
      keyedPage.on('page-callback-triggered', event => {
        if (event.name === 'mainPing')
          calls.push({ payload: event.payload, frameId: event.frameId });
      });
      await keyedPage.addNewDocumentScript(`callback('mainPing', location.pathname)`, false, {
        mainPing: null,
      });
      await keyedPage.goto(server.url('tamperable.html'));
      await keyedPage.mainFrame.waitForLoad({ loadStatus: 'DomContentLoaded' });
      await waitFor(() => calls.length >= 1);
      expect(calls).toEqual([
        { payload: '/tamperable.html', frameId: keyedPage.mainFrame.frameId },
      ]);
    });
  });

  describe('screenshots', () => {
    it('should be able to take a viewport screenshot', async () => {
      await setContent(
        page,
        `<div style="height: 500px; width: 500px; background:blue">&nbsp;</div>
         <div style="height: 200px; width: 100px; background:red">&nbsp;</div>`,
      );
      const screenshot = await page.screenshot({ format: 'png' });

      const viewport = await page.mainFrame.getWindowOffset();
      expect(sizeOf(screenshot)).toStrictEqual({
        width: viewport.innerWidth,
        type: 'png',
        height: viewport.innerHeight,
      });
    });

    it('should screenshot only the visible page', async () => {
      await setContent(
        page,
        `<div style="height: 5000px; width: 1px; background:green">&nbsp;</div>`,
      );
      const screenshot = await page.screenshot({ format: 'jpeg', jpegQuality: 1 });
      const viewport = await page.mainFrame.getWindowOffset();
      expect(sizeOf(screenshot)).toStrictEqual({
        width: viewport.innerWidth,
        type: 'jpg',
        height: viewport.innerHeight,
      });
    });

    it('should be able to take a clipped rect screenshot', async () => {
      await setContent(
        page,
        `<div style="height: 500px; width: 500px; background:blue">&nbsp;</div>
         <div style="height: 200px; width: 100px; background:red">&nbsp;</div>`,
      );
      const screenshot = await page.screenshot({
        format: 'png',
        rectangle: {
          width: 500,
          height: 500,
          x: 0,
          y: 0,
          scale: 1,
        },
      });
      expect(sizeOf(screenshot).height).toBe(500);
    });

    it('should be able to take a full page screenshot', async () => {
      await setContent(
        page,
        `<style>body,div {margin:0;padding:0}</style>
         <div style="height: 2500px; width: 1px; background:blue">&nbsp;</div>
         <div style="height: 200px; width: 100px; background:red">&nbsp;</div>`,
      );
      const screenshot = await page.screenshot({
        format: 'jpeg',
        jpegQuality: 1,
        fullPage: true,
      });
      expect(sizeOf(screenshot).height).toBe(2700);
    });

    it('should be able to take a clipped rect screenshot outside of viewport', async () => {
      await setContent(
        page,
        `<style>body,div {margin:0;padding:0}</style>
        <div style="height: 2500px; width: 50px;"></div>
        <div style="height: 200px; width: 100px; background:red">&nbsp;</div>`,
      );
      const screenshot = await page.screenshot({
        format: 'png',
        rectangle: {
          width: 500,
          height: 2700,
          x: 0,
          y: 0,
          scale: 1,
        },
      });
      const pixel = await page.evaluate(`(async () => {
        const image = new Image();
        image.src = 'data:image/png;base64,${screenshot.toString('base64')}';
        await image.decode();
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.drawImage(image, 50, 2600, 1, 1, 0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      })()`);
      expect(pixel).toEqual([255, 0, 0, 255]);
      expect(sizeOf(screenshot).height).toBe(2700);
    });
  });

  describe('crash', () => {
    it('should emit crash event when page crashes', async () => {
      page.navigate('chrome://crash').catch(() => {});
      await expect(page.waitOn('crashed')).resolves.toMatchObject({
        error: new Error('Target Crashed'),
      });
    });
  });

  describe('ensure no hanging', () => {
    it('clicking on links which do not commit navigation', async () => {
      await page.goto(server.emptyPage);
      await setContent(page, `<a href='${server.emptyPage}'>foobar</a>`);
      await page.click('a');
      await expect(page.close()).resolves.toBe(undefined);
    });

    it('calling window.stop async', async () => {
      server.setRoute('/empty.html', async () => {});
      await expect(
        page.evaluate(
          `((url) => {
    window.location.href = url;
    setTimeout(() => window.stop(), 100);
  })('${server.emptyPage}')`,
        ),
      ).resolves.toBe(undefined);
    });

    it('calling window.stop sync', async () => {
      await expect(
        page.evaluate(`(url => {
      window.location.href = url;
      window.stop();
    })('${server.emptyPage}')`),
      ).resolves.toBe(undefined);
    });

    it('assigning location to about:blank', async () => {
      await page.goto(server.emptyPage);
      await expect(page.evaluate(`window.location.href = "about:blank";`)).resolves.toBe(
        'about:blank',
      );
    });

    it('assigning location to about:blank after non-about:blank', async () => {
      server.setRoute('/empty.html', async () => {});
      await expect(
        page.evaluate(`
    window.location.href = "${server.emptyPage}";
    window.location.href = "about:blank";`),
      ).resolves.toBe('about:blank');
    });

    it('should work when subframe issues window.stop()', async () => {
      server.setRoute('/frames/style.css', () => {});
      const navigationPromise = page.goto(`${server.baseUrl}/frames/one-frame.html`);
      await page.waitOn('frame-created');
      const frame = page.frames[1];
      const loaded = page.mainFrame.waitOn('frame-lifecycle', ev => ev.name === 'load');
      await new Promise<void>(resolve => {
        frame.on('frame-navigated', () => resolve());
      });
      await frame.evaluate(`window.stop()`);
      await expect(navigationPromise).resolves.toBeTruthy();
      await expect(loaded).resolves.toBeTruthy();
    });
  });
});
