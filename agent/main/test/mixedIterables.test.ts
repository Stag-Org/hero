import { browserEngineOptions } from '@stag-org/unblocked-agent-testing/browserUtils';
import { TestLogger } from '@stag-org/unblocked-agent-testing/index';
import { Browser, BrowserContext, Page } from '../index';
import { TestServer } from './server';

let server: TestServer;
let page: Page;
let browser: Browser;
let context: BrowserContext;
beforeAll(async () => {
  server = await TestServer.create(0);
  browser = new Browser(browserEngineOptions);
  await browser.launch();
  context = await browser.newContext({ logger: TestLogger.forTest(module) });
  page = await context.newPage();
  await page.goto(server.emptyPage);
  await page.waitForLoad('DomContentLoaded');
  await page.mainFrame.evaluate(
    `
    window.nodesFirst = [document.body, 'ready', 3, null];
    window.nodesLast = ['ready', 3, null, document.body];
    window.nodesOnly = [document.body];
    window.valuesOnly = ['ready', 3, null];
    true
  `,
    { isolateFromWebPageEnvironment: page.installJsPathIntoIsolatedContext },
  );
});
afterAll(async () => {
  await page?.close();
  await context?.close();
  await browser?.close();
  await server?.stop();
});

test('a scalar after a node is not tracked as a node', async () => {
  const result = await page.mainFrame.jsPath.getNodePointer(['nodesFirst']);
  expect(result.nodePointer).toMatchObject({
    iterableNodePointerIndices: [0],
    iterableItems: [{ type: 'HTMLBodyElement', id: expect.any(Number) }, 'ready', 3, null],
  });
});
test('a node after scalars retains its id and source position', async () => {
  const paths = page.mainFrame.jsPath;
  const result = await paths.getNodePointer(['nodesLast']);
  expect(result.nodePointer).toMatchObject({
    iterableNodePointerIndices: [3],
    iterableItems: ['ready', 3, null, { type: 'HTMLBodyElement', id: expect.any(Number) }],
  });
});
test('uniform collections retain their wire format', async () => {
  const paths = page.mainFrame.jsPath;
  const nodes = await paths.getNodePointer(['nodesOnly']);
  const values = await paths.getNodePointer(['valuesOnly']);
  expect(nodes.nodePointer?.iterableIsNodePointers).toBe(true);
  expect(values.nodePointer?.iterableItems).toEqual(['ready', 3, null]);
  expect(values.nodePointer?.iterableIsNodePointers).toBeFalsy();
});
