import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import IPageConsoleMessage from '@stag-org/hero-interfaces/IPageConsoleMessage';

// pageConsole is off by default: it switches on Chrome's Console domain, which can get a session detected (#41)
let koaServer: ITestKoaServer;
beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
  koaServer.get('/logs', ctx => {
    ctx.body = `<body><script>
      console.log('loaded', 1);
      document.addEventListener('click', () => console.error('clicked'));
    </script><div style="height:100px">click</div></body>`;
  });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function waitFor(check: () => boolean, timeoutMs = 10e3): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

describe('pageConsole', () => {
  it('reports the page’s console messages to tab.on("console")', async () => {
    const hero = new Hero({ pageConsole: true });
    Helpers.needsClosing.push(hero);
    const messages: IPageConsoleMessage[] = [];
    await hero.activeTab.on('console', message => messages.push(message));

    await hero.goto(`${koaServer.baseUrl}/logs`);
    await hero.waitForPaintingStable();
    await hero.click(hero.document.querySelector('div'));
    await waitFor(() => messages.length >= 2);

    expect(messages[0]).toMatchObject({ type: 'log', message: 'loaded 1' });
    expect(messages[0].location).toContain(`${koaServer.baseUrl}/logs:`);
    expect(messages[1]).toMatchObject({ type: 'error', message: 'clicked' });
    expect(messages[0].frameId).toBe(await hero.activeTab.mainFrameEnvironment.frameId);
  });

  it('reports nothing by default', async () => {
    const hero = new Hero();
    Helpers.needsClosing.push(hero);
    const messages: IPageConsoleMessage[] = [];
    await hero.activeTab.on('console', message => messages.push(message));

    await hero.goto(`${koaServer.baseUrl}/logs`);
    await hero.waitForPaintingStable();
    await hero.click(hero.document.querySelector('div'));
    await new Promise(resolve => setTimeout(resolve, 500));

    expect(messages).toEqual([]);
  });
});
