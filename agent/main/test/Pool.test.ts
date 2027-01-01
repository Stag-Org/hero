import Resolvable from '@stag-org/commons/lib/Resolvable';
import * as http from 'http';
import { BrowserUtils, Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestHttpServer } from '@stag-org/unblocked-agent-testing/helpers';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import { UnblockedPluginClassDecorator } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { Pool } from '../index';
import Agent from '../lib/Agent';

let httpServer: ITestHttpServer<http.Server>;

beforeAll(async () => {
  httpServer = await Helpers.runHttpServer({ onlyCloseOnFinal: true });
});
afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);
beforeEach(() => {
  TestLogger.testNumber += 1;
});
describe('Pool tests', () => {
  it('waits for an asynchronous plugin configure before starting (#202)', async () => {
    const pool = new Pool({ maxConcurrentAgents: 1, ...BrowserUtils.newPoolOptions });
    Helpers.needsClosing.push(pool);
    await pool.start();
    const configuredAtStart: Record<string, boolean> = {};

    const agent = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent);
    let pluginConfigured = false;
    agent.hook({
      async configure() {
        await new Promise(resolve => setTimeout(resolve, 200));
        pluginConfigured = true;
      },
      onNewBrowserContext() {
        configuredAtStart.browserContext = pluginConfigured;
        return Promise.resolve();
      },
    } as any);
    await agent.open();
    expect(configuredAtStart.browserContext).toBe(true);
    await agent.close();

    const httpOnly = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(httpOnly);
    let httpPluginConfigured = false;
    httpOnly.hook({
      async configure() {
        await new Promise(resolve => setTimeout(resolve, 200));
        httpPluginConfigured = true;
      },
      onHttpAgentInitialized() {
        configuredAtStart.http = httpPluginConfigured;
        return Promise.resolve();
      },
    } as any);
    await httpOnly.openHttpOnly();
    expect(configuredAtStart.http).toBe(true);
    await httpOnly.close();
    await pool.close();
  }, 20e3);

  it('should be able to get multiple entries out of the pool', async () => {
    const pool = new Pool({ maxConcurrentAgents: 3, ...BrowserUtils.newPoolOptions });
    Helpers.needsClosing.push(pool);
    expect(pool.activeAgentsCount).toBe(0);

    const agent1 = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent1);
    const page1 = await agent1.newPage();
    // #1
    await page1.goto(`${httpServer.baseUrl}/pool1`);
    expect(pool.activeAgentsCount).toBe(1);

    const agent2 = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent2);
    const page2 = await agent2.newPage();

    // #2
    await page2.goto(`${httpServer.baseUrl}/pool2`);
    expect(pool.activeAgentsCount).toBe(2);

    const agent3 = pool.createAgent({ logger: TestLogger.forTest(module) });
    const page3 = await agent3.newPage();
    Helpers.needsClosing.push(agent3);

    // #3
    await page3.goto(`${httpServer.baseUrl}/pool3`);
    expect(pool.activeAgentsCount).toBe(3);

    // #4
    const agent4 = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent4);
    const slot = vi.spyOn(pool, 'waitForAvailability');
    const pendingPage = agent4.newPage();
    await vi.waitFor(() => expect(slot).toHaveBeenCalledWith(agent4));
    expect(pool.activeAgentsCount).toBe(3);
    slot.mockRestore();
    await agent1.close();
    const page4 = await pendingPage;

    // should give straight to this waiting promise
    expect(pool.activeAgentsCount).toBe(3);
    await page4.goto(`${httpServer.baseUrl}/pool4`);
    await agent4.close();
    expect(pool.activeAgentsCount).toBe(2);

    await Promise.all([agent1.close(), agent2.close(), agent3.close()]);
    expect(pool.activeAgentsCount).toBe(0);
    await pool.close();
  }, 15e3);

  it('should be able to maximize sessions per browser', async () => {
    const pool = new Pool({
      maxConcurrentAgents: 4,
      maxConcurrentAgentsPerBrowser: 2,
      ...BrowserUtils.newPoolOptions,
    });
    Helpers.needsClosing.push(pool);
    expect(pool.activeAgentsCount).toBe(0);

    const agents: Agent[] = [];
    for (let i = 0; i < 4; i += 1) {
      const agent = pool.createAgent({ logger: TestLogger.forTest(module) });
      Helpers.needsClosing.push(agent);
      const page = await agent.newPage();
      await page.goto(`${httpServer.baseUrl}/pool${i + 1}`);
      agents.push(agent);
    }
    expect(pool.activeAgentsCount).toBe(4);
    expect(pool.browsersById.size).toBe(2);
    // @ts-expect-error
    const agentsByBrowserId = pool.agentsByBrowserId;
    // @ts-expect-error
    const browserIdByAgentId = pool.browserIdByAgentId;

    expect(Object.keys(browserIdByAgentId).length).toBe(4);

    expect(Object.keys(agentsByBrowserId).length).toBe(2);

    [...pool.browsersById.values()].forEach(x => expect(x.browserContextsById.size).toBe(2));
    const nextAgent = pool.createAgent({ logger: TestLogger.forTest(module) });
    expect(pool.activeAgentsCount).toBe(4);
    const toClose = agents.shift();
    const closeBrowserId = toClose!.browserContext!.browserId;
    await toClose!.close();
    expect(pool.activeAgentsCount).toBe(3);

    expect(Object.keys(browserIdByAgentId).length).toBe(3);
    expect(Object.keys(agentsByBrowserId).length).toBe(2);
    expect(agentsByBrowserId[closeBrowserId]).toBe(1);
    Helpers.needsClosing.push(nextAgent);
    agents.push(nextAgent);
    await nextAgent.newPage();
    expect(pool.activeAgentsCount).toBe(4);
    expect(Object.keys(agentsByBrowserId).length).toBe(2);
    expect(agentsByBrowserId[closeBrowserId]).toBe(2);
    expect(pool.browsersById.size).toBe(2);

    await Promise.all(agents.map(x => x.close()));
  }, 15e3);

  it('reuses the same browser', async () => {
    const pool = new Pool({
      maxConcurrentAgents: 1,
      maxConcurrentAgentsPerBrowser: 1,
    });
    Helpers.needsClosing.push(pool);

    for (let i = 0; i < 5; i += 1) {
      const agent = pool.createAgent({
        logger: TestLogger.forTest(module),
      });
      Helpers.needsClosing.push(agent);
      const page = await agent.newPage();
      await page.goto(`${httpServer.baseUrl}/pool${i + 1}`);

      await expect(page.execJsPath(['document', 'title'])).resolves.toBeTruthy();

      await agent.close();
      expect(pool.activeAgentsCount).toBe(0);
      expect(pool.browsersById.size).toBe(1);
    }
  });

  it('should emit events when all pages are closed', async () => {
    const pool = new Pool(BrowserUtils.newPoolOptions);
    Helpers.needsClosing.push(pool);

    const agent = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    await page.goto(`${httpServer.baseUrl}/context-events`);
    const allPagesClosed = vi.fn();
    page.browserContext.on('all-pages-closed', allPagesClosed);

    await page.close();

    expect(allPagesClosed).toHaveBeenCalledTimes(1);
    await pool.close();
  });

  it('should emit an event when a browser has no open windows', async () => {
    const pool = new Pool(BrowserUtils.newPoolOptions);
    Helpers.needsClosing.push(pool);

    const agent1 = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent1);
    const page = await agent1.newPage();
    await page.goto(`${httpServer.baseUrl}/no-windows`);

    const agent2 = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent2);
    const page2 = await agent2.newPage();
    await page2.goto(`${httpServer.baseUrl}/no-windows2`);

    const browserWindowsClosed = vi.fn();
    const didCallPromise = new Resolvable<void>();

    pool.on('browser-has-no-open-windows', () => {
      browserWindowsClosed();
      didCallPromise.resolve();
    });

    await page.close();

    expect(browserWindowsClosed).toHaveBeenCalledTimes(0);
    await page2.close();
    await didCallPromise.promise;
    expect(browserWindowsClosed).toHaveBeenCalledTimes(1);
    await pool.close();
  });

  it('should emit all browsers closed event', async () => {
    const pool = new Pool(BrowserUtils.newPoolOptions);
    Helpers.needsClosing.push(pool);

    const agent = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent);
    const page = await agent.newPage();

    const allBrowsersTriggered = new Resolvable<void>();
    const allBrowsersClosedEvent = vi.fn();
    pool.on('all-browsers-closed', () => {
      allBrowsersTriggered.resolve();
      allBrowsersClosedEvent();
    });

    const browsers = pool.browsersById;
    expect(browsers.size).toBe(1);

    const browser1 = [...browsers.values()][0];
    expect(allBrowsersClosedEvent).toHaveBeenCalledTimes(0);

    // TODO we fixed this in test here, should browser.ts always assign new dataDir. Seems this
    // behaviour is good so we can always pass it, but then you have to know what you are doing.
    const browserEngine: IBrowserEngine = {
      ...browser1.engine,
      userDataDir: undefined,
      launchArguments: [
        ...browser1.engine.launchArguments.filter(arg => !arg.includes('--user-data-dir=')),
        'test2',
      ],
    };

    const browser2 = await pool.getBrowser(browserEngine, '2', {});

    expect(browsers.size).toBe(2);
    expect(allBrowsersClosedEvent).toHaveBeenCalledTimes(0);

    await page.close();
    await browser1.close();
    expect(allBrowsersClosedEvent).toHaveBeenCalledTimes(0);

    await browser2.close();
    await allBrowsersTriggered.promise;
    expect(allBrowsersClosedEvent).toHaveBeenCalledTimes(1);
    await pool.close();
  });

  test('should be able to use an upstream proxy with mitm disabled', async () => {
    const proxyServer = await Helpers.runHttpServer();
    const httpsServer = await Helpers.runHttpsServer((req, res) => res.end('good'));
    const upstreamProxyUrl = proxyServer.url.replace(/\/$/, '');

    let upstreamProxyConnected = false;
    proxyServer.on('connect', (req: http.IncomingMessage, socket: any) => {
      upstreamProxyConnected = true;
      socket.end();
    });

    const pool = new Pool(BrowserUtils.newPoolOptions);
    Helpers.needsClosing.push(pool);
    await pool.start();

    @UnblockedPluginClassDecorator
    class TestPlugin {
      static id = 'TestPlugin';
      static shouldActivate(profile: IEmulationProfile): boolean {
        profile.upstreamProxyUrl = upstreamProxyUrl;
        profile.options!.disableMitm = true;
        return true;
      }
    }

    const agent = pool.createAgent({ logger: TestLogger.forTest(module), plugins: [TestPlugin] });
    Helpers.needsClosing.push(agent);
    expect(agent.plugins.profile.options!.disableMitm).toBe(true);
    const page = await agent.newPage();
    expect(agent.browserContext!.proxy!.address).toBe(proxyServer.baseUrl);

    await page.goto(httpsServer.baseUrl).catch(console.error);

    expect(upstreamProxyConnected).toBe(true);
  });

  describe('at a capacity of one', () => {
    it('cancels an agent that closes while it waits for availability (#188)', async () => {
      const pool = new Pool({ maxConcurrentAgents: 1 });
      Helpers.needsClosing.push(pool);
      const holder = pool.createAgent({ logger: TestLogger.forTest(module) });
      Helpers.needsClosing.push(holder);
      await pool.waitForAvailability(holder);

      const waiter = pool.createAgent({ logger: TestLogger.forTest(module) });
      Helpers.needsClosing.push(waiter);
      const waited = pool.waitForAvailability(waiter).then(
        () => 'admitted',
        () => 'cancelled',
      );
      await waiter.close();
      await expect(within(waited, 500)).resolves.toBe('cancelled');

      await holder.close();
      expect(pool.activeAgentsCount).toBe(0);

      const next = pool.createAgent({ logger: TestLogger.forTest(module) });
      Helpers.needsClosing.push(next);
      const admitted = pool.waitForAvailability(next).then(() => 'admitted');
      await expect(within(admitted, 500)).resolves.toBe('admitted');
      expect(pool.activeAgentsCount).toBe(1);
      await next.close();
      expect(pool.activeAgentsCount).toBe(0);
    });

    it('forgets closed agents that never held a browser slot (#189)', async () => {
      const pool = new Pool({ maxConcurrentAgents: 1 });
      Helpers.needsClosing.push(pool);
      for (let i = 0; i < 3; i += 1) {
        const browserless = pool.createAgent({ logger: TestLogger.forTest(module) });
        Helpers.needsClosing.push(browserless);
        await browserless.openHttpOnly();
        await browserless.close();
      }
      expect(pool.agentsById.size).toBe(0);

      const holder = pool.createAgent({ logger: TestLogger.forTest(module) });
      Helpers.needsClosing.push(holder);
      await pool.waitForAvailability(holder);
      const waiter = pool.createAgent({ logger: TestLogger.forTest(module) });
      Helpers.needsClosing.push(waiter);
      const waited = pool.waitForAvailability(waiter).catch(() => null);
      await waiter.close();
      await holder.close();
      await within(waited, 500);
      expect(pool.agentsById.size).toBe(0);
      expect(pool.activeAgentsCount).toBe(0);
    });
  });
});

async function within<T>(promise: Promise<T>, millis: number): Promise<T | 'still waiting'> {
  let timeout: NodeJS.Timeout | undefined;
  const expired = new Promise<'still waiting'>(resolve => {
    timeout = setTimeout(() => resolve('still waiting'), millis);
  });
  return await Promise.race([promise, expired]).finally(() => clearTimeout(timeout));
}
