import { TestLogger } from '@stag-org/unblocked-agent-testing';
import { browserEngineOptions, PageHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { TestServer } from './server';
import { Browser } from '../index';
import Page from '../lib/Page';
import BrowserContext from '../lib/BrowserContext';
import { IPageEvents } from '@stag-org/unblocked-specification/agent/browser/IPage';

// Page.relayConsoleMessages is off by default: it switches on Chrome's Console domain, which a page may be able to
// detect (#41)
describe('page console messages', () => {
  let server: TestServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  const devtoolsMethods: string[] = [];

  beforeAll(async () => {
    const hooks = new PageHooks();
    server = await TestServer.create(0);
    browser = new Browser(browserEngineOptions, hooks);
    await browser.launch();
    context = await browser.newContext({ logger: TestLogger.forTest(module) });
    context.hooks = hooks;
    context.devtoolsSessionLogger!.on('devtools-message', event => {
      if (event.direction === 'send' && event.method) devtoolsMethods.push(event.method);
    });
  });

  beforeEach(async () => {
    TestLogger.testNumber += 1;
    devtoolsMethods.length = 0;
    page = await context.newPage();
    server.reset();
  });

  afterEach(async () => {
    await page.close();
  });

  afterAll(async () => {
    await server.stop();
    await context.close();
    await browser.close();
  });

  function collect(target: Page): IPageEvents['console'][] {
    const messages: IPageEvents['console'][] = [];
    target.on('console', message => messages.push(message));
    return messages;
  }

  async function waitFor(check: () => boolean, timeoutMs = 5e3): Promise<void> {
    const start = Date.now();
    while (!check()) {
      if (Date.now() - start > timeoutMs) throw new Error('Timed out');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }

  it('reports uncaught exceptions with the page frame when subscribed', async () => {
    await page.goto(server.emptyPage);
    const pending = page.waitOn('page-error');
    await page.evaluate("setTimeout(() => { throw new Error('fixture failure'); }, 0)");
    const event = await pending;
    expect(event.error.stack).toContain('fixture failure');
    expect(event.frameId).toBe(page.mainFrame.frameId);
  });

  it('relays nothing, and leaves the Console domain off, by default', async () => {
    const messages = collect(page);
    await page.goto(server.emptyPage);
    await page.evaluate(`console.log('hello')`);
    // give a message that would be relayed time to arrive
    await new Promise(resolve => setTimeout(resolve, 200));
    expect(messages).toEqual([]);
    expect(devtoolsMethods).not.toContain('Console.enable');
  });

  it('relays the page’s messages once asked', async () => {
    await page.relayConsoleMessages();
    const messages = collect(page);
    await page.goto(server.emptyPage);
    await page.evaluate(`console.log('hello', 5, { foo: 'bar' }); console.warn('careful')`);
    await waitFor(() => messages.length >= 2);
    expect(devtoolsMethods).toContain('Console.enable');
    expect(messages[0]).toMatchObject({
      frameId: page.mainFrame.frameId,
      type: 'log',
      message: 'hello 5 [object Object]',
    });
    expect(messages[1]).toMatchObject({ type: 'warning', message: 'careful' });
  });

  it('relays the same message twice', async () => {
    await page.relayConsoleMessages();
    const messages = collect(page);
    await page.goto(server.emptyPage);
    await page.evaluate(`for (let i = 0; i < 2; ++i) console.log('hello');`);
    await waitFor(() => messages.length >= 2);
    expect(messages.map(x => x.message)).toEqual(['hello', 'hello']);
  });

  it('names the frame whose document logged the message', async () => {
    await page.relayConsoleMessages();
    const messages = collect(page);
    server.setRoute('/child.html', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(`<script>console.log('from the child')</script>`);
    });
    await page.goto(server.emptyPage);
    await page.evaluate(`new Promise(resolve => {
      const iframe = document.createElement('iframe');
      iframe.onload = resolve;
      iframe.src = '/child.html';
      document.body.appendChild(iframe);
    })`);
    await waitFor(() => messages.some(x => x.message === 'from the child'));
    const child = page.frames.find(x => x !== page.mainFrame)!;
    expect(messages.find(x => x.message === 'from the child')!.frameId).toBe(child.frameId);
  });

  function addIframe(src: string): Promise<unknown> {
    return page.evaluate(`new Promise(resolve => {
      const iframe = document.createElement('iframe');
      iframe.onload = resolve;
      iframe.src = ${JSON.stringify(src)};
      document.body.appendChild(iframe);
    })`);
  }

  function childFrameId(): number {
    const children = page.frames.filter(x => x !== page.mainFrame);
    expect(children).toHaveLength(1);
    return children[0].frameId;
  }

  it('names the live frame when an iframe is replaced by one with the same URL', async () => {
    await page.relayConsoleMessages();
    const messages = collect(page);
    server.setRoute('/child.html', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(`<script>console.log('from the child')</script>`);
    });
    await page.goto(server.emptyPage);
    const fromChild = (): IPageEvents['console'][] =>
      messages.filter(x => x.message === 'from the child');

    await addIframe('/child.html');
    await waitFor(() => fromChild().length >= 1);
    const firstFrameId = childFrameId();
    expect(fromChild()[0].frameId).toBe(firstFrameId);

    await page.evaluate(`document.querySelector('iframe').remove()`);
    await waitFor(() => page.frames.length === 1);
    await addIframe('/child.html');
    await waitFor(() => fromChild().length >= 2);
    const secondFrameId = childFrameId();
    expect(secondFrameId).not.toBe(firstFrameId);
    expect(fromChild()[1].frameId).toBe(secondFrameId);
  });

  it('names a data: iframe', async () => {
    await page.relayConsoleMessages();
    const messages = collect(page);
    await page.goto(server.emptyPage);
    await addIframe(`data:text/html,<script>console.log('from data')</script>`);
    await waitFor(() => messages.some(x => x.message === 'from data'));
    expect(messages.find(x => x.message === 'from data')!.frameId).toBe(childFrameId());
  });

  it('names an iframe that changed its URL with pushState or a hash', async () => {
    await page.relayConsoleMessages();
    const messages = collect(page);
    server.setRoute('/child.html', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(`<script>
        history.pushState({}, '', '/step2');
        setTimeout(() => {
          console.log('after pushState');
          location.hash = 'later';
          setTimeout(() => console.log('after hash'), 50);
        }, 50);
      </script>`);
    });
    await page.goto(server.emptyPage);
    await addIframe('/child.html');
    await waitFor(() => messages.some(x => x.message === 'after hash'));
    const frameId = childFrameId();
    expect(messages.find(x => x.message === 'after pushState')!.frameId).toBe(frameId);
    expect(messages.find(x => x.message === 'after hash')!.frameId).toBe(frameId);
  });

  it('names an iframe loaded from a URL with a fragment', async () => {
    await page.relayConsoleMessages();
    const messages = collect(page);
    server.setRoute('/child.html', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(`<script>console.log('from the fragment child')</script>`);
    });
    await page.goto(server.emptyPage);
    await addIframe('/child.html#config');
    await waitFor(() => messages.some(x => x.message === 'from the fragment child'));
    expect(messages.find(x => x.message === 'from the fragment child')!.frameId).toBe(
      childFrameId(),
    );
  });
});
