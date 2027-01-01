import ISessionPage from '@double-agent/collect/interfaces/ISessionPage';
import UnblockedRunner from '../lib/UnblockedRunner';
import PuppeteerRunner from '../lib/PuppeteerRunner';

// A page whose own script opens the next page (#300): runners wait for that navigation instead of opening the next
// page themselves, so the next page records the script's request. collect/test/pluginFixes.test.ts checks the flag.

test("a runner waits for the page's own navigation before the next step", async () => {
  const page: ISessionPage = {
    url: 'https://sub.test/useJsToLoadNextPage?sessionId=1',
    navigatesItself: true,
  };
  let url = page.url;
  const gotos: string[] = [];
  const fakePage: any = {
    url: () => url,
    goto: async (to: string) => {
      gotos.push(to);
      url = to;
      return { status: () => 200 };
    },
  };
  const runner = new PuppeteerRunner(fakePage);
  runner.hasNavigated = true;
  const startedAt = Date.now();
  // the script navigates 2 seconds after the page is ready
  setTimeout(() => (url = 'https://main.test/page2?sessionId=1'), 500);
  await runner.runPage({} as any, page, '[1.1]');
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(450);
  expect(url).toBe('https://main.test/page2?sessionId=1');
  // the next page is already open, so the runner doesn't load it again
  await runner.runPage({} as any, { url: 'https://main.test/page2?sessionId=1' }, '[1.2]');
  expect(gotos).toEqual([]);
});

test('both runners reject an HTTP failure so the batch can clean up', async () => {
  const page = { goto: async () => ({ status: () => 503, response: { statusCode: 503 } }) } as any;
  const runner = new UnblockedRunner({ browserContext: { resources: {} } } as any, page);
  for (const client of [runner, new PuppeteerRunner(page)]) {
    await expect(
      client.runPage({} as any, { url: 'https://example.test/' }, 'test'),
    ).rejects.toThrow('HTTP 503');
  }
});
