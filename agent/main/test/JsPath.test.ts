import { browserEngineOptions } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing/index';
import { IJsPath } from '@stag-org/js-path';
import { Browser, BrowserContext, Page } from '../index';
import { JsPath } from '../lib/JsPath';
import Frame from '../lib/Frame';
import { TestServer } from './server';

class TestJsPath extends JsPath {
  public redirectNodePointer(jsPath: IJsPath): IJsPath {
    this.replaceRedirectedJsPathNodePointer(jsPath);
    return jsPath;
  }
}

function createJsPath(redirects: { [nodeId: number]: number }): TestJsPath {
  const jsPath = new TestJsPath({} as Frame, TestLogger.forTest(module));
  // a lookup limit makes a redirect walk that never ends fail the test instead of stalling it
  let lookups = 0;
  (jsPath as any).nodeIdRedirectToNewNodeId = new Proxy(redirects, {
    get(target, nodeId) {
      lookups += 1;
      if (lookups > 100) throw new Error('Too many node redirect lookups');
      return Reflect.get(target, nodeId);
    },
  });
  return jsPath;
}

test('should follow node redirects to the newest node', () => {
  const jsPath = createJsPath({ 7: 13, 13: 21 });
  expect(jsPath.redirectNodePointer([7, 'textContent'])).toEqual([21, 'textContent']);
  expect(jsPath.redirectNodePointer([13, 'textContent'])).toEqual([21, 'textContent']);
  expect(jsPath.redirectNodePointer([21, 'textContent'])).toEqual([21, 'textContent']);
  expect(jsPath.redirectNodePointer(['document', 'body'])).toEqual(['document', 'body']);
});

test('should stop following node redirects that form a cycle', () => {
  const jsPath = createJsPath({ 7: 13, 13: 7, 5: 7, 9: 9 });
  expect(jsPath.redirectNodePointer([7, 'textContent'])).toEqual([13, 'textContent']);
  expect(jsPath.redirectNodePointer([13, 'textContent'])).toEqual([7, 'textContent']);
  expect(jsPath.redirectNodePointer([5, 'textContent'])).toEqual([13, 'textContent']);
  expect(jsPath.redirectNodePointer([9, 'textContent'])).toEqual([9, 'textContent']);
});

describe('JsPath method arguments', () => {
  let server: TestServer;
  let page: Page;
  let browser: Browser;
  let context: BrowserContext;

  beforeAll(async () => {
    server = await TestServer.create(0);
    browser = new Browser(browserEngineOptions);
    await browser.launch();
    const logger = TestLogger.forTest(module);
    context = await browser.newContext({ logger });
  });

  afterEach(async () => {
    await page.close().catch(() => null);
    server.reset();
    await Helpers.afterEach();
  });

  beforeEach(async () => {
    TestLogger.testNumber += 1;
    page = await context.newPage();
    server.setRoute('/args.html', (req, res) => {
      res.end('<body><h1>Title</h1></body>');
    });
    await page.goto(`${server.baseUrl}/args.html`);
    await page.waitForLoad('DomContentLoaded');
  });

  afterAll(async () => {
    await server.stop();
    await context.close().catch(() => null);
    await browser.close();
    await Helpers.afterAll();
  });

  it('preserves native nodes and invalidates their handles on document replacement', async () => {
    await page.evaluate("document.body.id='body'");
    const result = await page.mainFrame.jsPath.exec([
      'document',
      'body',
      ['getAttributeNode', 'id'],
    ]);
    expect(result.nodePointer?.type).toBe('Attr');
    const prior = page.mainFrame.jsPath;
    await page.goto(server.baseUrl + '/args.html?next');
    await page.waitForLoad('DomContentLoaded');
    expect(page.mainFrame.jsPath).toBe(prior);
    await expect(prior.exec([result.nodePointer!.id, 'value'])).rejects.toThrow();
  });

  it('passes string arguments to the page as they are', async () => {
    const value = `$$jsPath=${JSON.stringify(['window', ['eval', '"from a path"']])}`;
    await page.mainFrame.jsPath.exec(['document', 'body', ['setAttribute', 'data-value', value]]);
    await expect(page.evaluate(`document.body.getAttribute('data-value')`)).resolves.toBe(value);
  });

  it('looks up an argument given as a nested path', async () => {
    const result = await page.mainFrame.jsPath.exec<boolean>([
      'document',
      'body',
      ['contains', { $$jsPath: ['document', ['querySelector', 'h1']] }],
    ]);
    expect(result.value).toBe(true);
  });
});

test('a successful void shadow-root action is not retried for another lookup', async () => {
  const paths = Object.assign(Object.create(JsPath.prototype), {
    replaceRedirectedJsPathNodePointer: vi.fn(),
    runInjectedScriptFn: vi.fn().mockResolvedValue({ value: undefined }),
    frame: {
      page: {
        installJsPathIntoIsolatedContext: true,
        framesManager: { shadowRoots: { checkHosts: vi.fn().mockResolvedValue(true) } },
      },
    },
  });
  await paths.runJsPath('exec', ['document', 'shadowRoot', ['click']]);
  expect(paths.runInjectedScriptFn).toHaveBeenCalledTimes(1);
});
