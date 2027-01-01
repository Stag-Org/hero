import { browserEngineOptions } from '@stag-org/unblocked-agent-testing/browserUtils';
import { TestLogger } from '@stag-org/unblocked-agent-testing/index';
import IBrowser from '@stag-org/unblocked-specification/agent/browser/IBrowser';
import { Browser, BrowserContext, Page } from '../index';
import { attachFrame, detachFrame, navigateFrame, waitForVisible } from './_pageTestUtils';
import { TestServer } from './server';
import DevtoolsSession from '../lib/DevtoolsSession';

describe('Frames Out of Process', () => {
  let server: TestServer;
  let page: Page;
  let browser: Browser;
  let context: BrowserContext;

  beforeAll(async () => {
    server = await TestServer.create(0);
    browser = new Browser(browserEngineOptions, {
      onNewBrowser(b: IBrowser) {
        b.engine.launchArguments.push('--site-per-process', '--host-rules=MAP * 127.0.0.1');
      },
    });
    await browser.launch();
    const logger = TestLogger.forTest(module);
    context = await browser.newContext({ logger });
  });

  afterEach(async () => {
    await page.close().catch(() => null);
    server.reset();
  });

  beforeEach(async () => {
    TestLogger.testNumber += 1;
    page = await context.newPage();
  });

  afterAll(async () => {
    await server.stop();
    await context.close().catch(() => null);
    await browser.close();
  });

  it('should treat OOP iframes and normal iframes the same', async () => {
    await page.goto(server.emptyPage);
    const framePromise = page.waitOn('frame-navigated', ({ frame }) => {
      return frame.url!.endsWith('/empty.html');
    });
    await attachFrame(page, 'frame1', server.emptyPage);
    await attachFrame(page, 'frame2', `${server.crossProcessBaseUrl}/empty.html`);
    await framePromise;
    expect(page.frames.filter(x => x.parentId === page.mainFrame.id)).toHaveLength(2);
  });

  it('relays storage updates and intercepts file choosers in the child process', async () => {
    await page.goto(server.emptyPage);
    const url = server.crossProcessBaseUrl + '/empty.html';
    const attached = page.waitOn('frame-navigated', event => event.frame.url === url);
    await attachFrame(page, 'child', url);
    const { frame } = await attached;
    expect(frame.isOopif()).toBe(true);
    const update = page.waitOn('dom-storage-updated', event => event.key === 'childKey', 5000);
    await frame.evaluate('sessionStorage.setItem("childKey", "childValue")');
    expect((await update).value).toBe('childValue');
    const chooser = page.waitOn('filechooser', undefined, 5000);
    await frame.devtoolsSession.send('Runtime.evaluate', {
      expression: `document.body.innerHTML = '<input type="file">'; document.querySelector("input").click()`,
      userGesture: true,
    });
    expect((await chooser).prompt.frameId).toBe(frame.frameId);
  });

  it('should track navigations within OOP iframes', async () => {
    await page.goto(server.emptyPage);
    // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
    const framePromise = page.waitOn('frame-navigated', ({ frame }) => {
      return frame.url === `${server.crossProcessBaseUrl}/empty.html`;
    });
    await attachFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);
    const { frame } = await framePromise;
    expect(frame.url).toContain('/empty.html');
    await navigateFrame(page, 'frame1', `${server.crossProcessBaseUrl}/assets/frame.html`);
    expect(frame.url).toContain('/assets/frame.html');
  });

  it('should support OOP iframes becoming normal iframes again', async () => {
    await page.goto(server.emptyPage);
    const framePromise = page.waitOn('frame-created');
    await attachFrame(page, 'frame1', server.emptyPage);
    const { frame } = await framePromise;
    expect(frame.isOopif()).toBe(false);
    await navigateFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);
    expect(frame.isOopif()).toBe(true);
    await navigateFrame(page, 'frame1', server.emptyPage);
    expect(frame.isOopif()).toBe(false);
    expect(page.frames).toHaveLength(2);
  });

  it('should support frames within OOP frames', async () => {
    await page.goto(server.emptyPage);
    const frame1Promise = page.waitOn('frame-navigated', ({ frame }) => {
      return frame.url === `${server.crossProcessBaseUrl}/frames/one-frame.html`;
    });
    const frame2Promise = page.waitOn('frame-navigated', ({ frame }) => {
      return frame.url === `${server.crossProcessBaseUrl}/frames/frame.html`;
    });
    await attachFrame(page, 'frame1', `${server.crossProcessBaseUrl}/frames/one-frame.html`);

    const [{ frame: frame1 }, { frame: frame2 }] = await Promise.all([
      frame1Promise,
      frame2Promise,
    ]);

    expect(await frame1.evaluate(`document.location.href`)).toMatch(/one-frame\.html$/);
    expect(await frame2.evaluate(`document.location.href`)).toMatch(/frames\/frame\.html$/);
  });

  it('should support OOP iframes getting detached', async () => {
    await page.goto(server.emptyPage);
    const framePromise = page.waitOn('frame-created');
    await attachFrame(page, 'frame1', server.emptyPage);

    const { frame } = await framePromise;
    expect(frame.isOopif()).toBe(false);
    await navigateFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);
    expect(frame.isOopif()).toBe(true);
    await detachFrame(page, 'frame1');
    if (browser.majorVersion >= 109) expect(page.frames).toHaveLength(1);
  });

  it('should support wait for navigation for transitions from local to OOPIF', async () => {
    await page.goto(server.emptyPage);
    const framePromise = page.waitOn('frame-created');
    await attachFrame(page, 'frame1', server.emptyPage);

    const { frame } = await framePromise;
    expect(frame.isOopif()).toBe(false);
    const target = `${server.crossProcessBaseUrl}/empty.html`;
    const navigation = page.waitOn(
      'frame-navigated',
      event => event.frame === frame && event.frame.url === target,
    );
    await navigateFrame(page, 'frame1', target);
    await navigation;
    const nav = await frame.waitForLoad({ loadStatus: 'JavascriptReady' });
    expect(nav?.finalUrl ?? nav?.requestedUrl).toBe(target);
    expect(frame.isOopif()).toBe(true);
    await detachFrame(page, 'frame1');
    if (browser.majorVersion >= 109) expect(page.frames).toHaveLength(1);
  });

  it('should keep track of a frames OOP state', async () => {
    await page.goto(server.emptyPage);
    // Wait for the frame's own navigation, not the iframe's load event in the parent.
    // An out-of-process frame reports its url on its own devtools session, and Hero
    // applies it only once that session is initialized, which can be after the load.
    // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
    const framePromise = page.waitOn('frame-navigated', ({ frame }) => {
      return frame.url === `${server.crossProcessBaseUrl}/empty.html`;
    });
    await attachFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);
    const { frame } = await framePromise;
    expect(frame.url).toContain('/empty.html');
    await navigateFrame(page, 'frame1', server.emptyPage);
    expect(frame.url).toBe(server.emptyPage);
  });

  it('should support evaluating in oop iframes', async () => {
    await page.goto(server.emptyPage);
    const framePromise = page.waitOn('frame-created');
    await attachFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);
    const { frame } = await framePromise;
    await frame.evaluate(`(() => {
      // @ts-ignore
      _test = 'Test 123!';
    })()`);
    const result = await frame.evaluate(`(()  => {
      // @ts-ignore
      return window._test;
    })()`);
    expect(result).toBe('Test 123!');
  });

  it('finds an oop iframe main world without enabling Runtime (#38)', async () => {
    const send = DevtoolsSession.prototype.send;
    const sentMethods: string[] = [];
    const sendSpy = vi.spyOn(DevtoolsSession.prototype, 'send').mockImplementation(function (
      this: DevtoolsSession,
      method: any,
      ...args: any[]
    ) {
      sentMethods.push(method);
      return (send as any).call(this, method, ...args);
    });
    try {
      await page.goto(server.emptyPage);
      const framePromise = page.waitOn('frame-created');
      await attachFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);
      const { frame } = await framePromise;
      expect(frame.isOopif()).toBe(true);
      await frame.evaluate('window.mainWorldValue = 1');
      expect(await frame.evaluate('window.mainWorldValue')).toBe(1);
      expect(
        await frame.evaluate('typeof window.mainWorldValue', {
          isolateFromWebPageEnvironment: true,
        }),
      ).toBe('undefined');
      expect(sentMethods).not.toContain('Runtime.enable');
    } finally {
      sendSpy.mockRestore();
    }
  });

  it('should provide access to elements', async () => {
    await page.goto(server.emptyPage);
    const framePromise = page.waitOn('frame-created');
    await attachFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);

    const { frame } = await framePromise;
    await frame.evaluate(`(() => {
      const button = document.createElement('button');
      button.id = 'test-button';
      button.innerText = 'click';
      button.onclick = () => {
        button.id = 'clicked';
      };
      document.body.appendChild(button);
    })()`);
    await page.evaluate(`(() => {
      document.body.style.border = '150px solid black';
      document.body.style.margin = '250px';
      document.body.style.padding = '50px';
    })()`);
    await waitForVisible(frame as any, '#test-button');
    await frame.click('#test-button');
    await expect(waitForVisible(frame as any, '#clicked')).resolves.toBeTruthy();
  });

  it('should report oopif frames', async () => {
    context.targetsById.clear();
    const frame = page.waitOn('frame-navigated', event => {
      return event.frame.url!.endsWith('/oopif.html');
    });
    await page.goto(`${server.baseUrl}/dynamic-oopif.html`);
    await frame;
    expect([...context.targetsById.values()].filter(x => x.type === 'iframe')).toHaveLength(1);
    expect(page.frames.length).toBe(2);
  });

  it('should wait for inner OOPIFs', async () => {
    context.targetsById.clear();
    await page.goto(`http://mainframe:${server.port}/main-frame.html`);
    const { frame: frame2 } = await page.waitOn('frame-navigated', x => {
      return x.frame.url!.endsWith('inner-frame2.html');
    });
    expect([...context.targetsById.values()].filter(x => x.type === 'iframe')).toHaveLength(2);
    expect(
      page.frames.filter(frame => {
        return frame.isOopif();
      }).length,
    ).toBe(2);
    await frame2.waitForLoad({ loadStatus: 'DomContentLoaded' });
    if (browser.majorVersion > 98) {
      expect(await frame2.evaluate(`document.querySelectorAll('button').length`)).toStrictEqual(1);
    }
  });

  it('should support frames within OOP iframes', async () => {
    const oopIframePromise = page.waitOn('frame-navigated', ({ frame }) => {
      return frame.url!.endsWith('/oopif.html');
    });
    await page.goto(`${server.baseUrl}/dynamic-oopif.html`);
    const { frame: oopIframe } = await oopIframePromise;
    await attachFrame(oopIframe as any, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);

    const frame1 = oopIframe.childFrames[0];
    expect(frame1.url).toMatch(/empty.html$/);
    await navigateFrame(oopIframe as any, 'frame1', `${server.crossProcessBaseUrl}/oopif.html`);
    expect(frame1.url).toMatch(/oopif.html$/);
    await frame1.evaluate(
      `location.href= "${server.crossProcessBaseUrl}/oopif.html#navigate-within-document"`,
    );
    await frame1.waitForLoad({ loadStatus: 'AllContentLoaded' });
    expect(frame1.url).toMatch(/oopif.html#navigate-within-document$/);
    await detachFrame(oopIframe as any, 'frame1');
    await new Promise(setImmediate);
    expect(oopIframe.childFrames).toHaveLength(0);
  });

  it('clickablePoint, boundingBox, boxModel should work for elements inside OOPIFs', async () => {
    await page.goto(server.emptyPage);
    const framePromise = page.waitOn('frame-created');
    await attachFrame(page, 'frame1', `${server.crossProcessBaseUrl}/empty.html`);
    const { frame } = await framePromise;
    await page.evaluate(`(() => {
      document.body.style.border = '50px solid black';
      document.body.style.margin = '50px';
      document.body.style.padding = '50px';
    })()`);
    await frame.evaluate(`(() => {
      const button = document.createElement('button');
      button.id = 'test-button';
      button.innerText = 'click';
      document.body.appendChild(button);
    })()`);
    const visibility = await waitForVisible(frame as any, '#test-button');
    const containerOffset = await frame.getContainerOffset();
    const result = visibility.boundingClientRect;
    expect(result!.x + containerOffset.x).toBeGreaterThan(150); // padding + margin + border left
    expect(result!.y + containerOffset.y).toBeGreaterThan(150); // padding + margin + border top
  });
});
