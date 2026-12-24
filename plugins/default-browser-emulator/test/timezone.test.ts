import { AddressInfo } from 'node:net';
import * as http from 'http';
import { createProxy } from 'proxy';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import BrowserEmulator from '../index';
import { IGeoIpResolver } from '../lib/GeoIp';

let koaServer: ITestKoaServer;
let pool: Pool;

const logger = TestLogger.forTest(module);
const hostTimezoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
// a timezone that is neither the host's nor UTC, so a pass can't be an accident
const geoTimezoneId = hostTimezoneId === 'Asia/Tokyo' ? 'America/Chicago' : 'Asia/Tokyo';
const originalResolver = BrowserEmulator.geoIpResolver;
const originalTimeoutMs = BrowserEmulator.geoIpLookupTimeoutMs;

const readTimezones = `(async () => {
  const read = () => ({
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    offset: new Date(1479579154987).getTimezoneOffset(),
  });
  const workerUrl = URL.createObjectURL(
    new Blob(['postMessage((' + read.toString() + ')())'], { type: 'text/javascript' }),
  );
  const worker = await new Promise(resolve => {
    new Worker(workerUrl).onmessage = message => resolve(message.data);
  });
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const iframe = frame.contentWindow.eval('(' + read.toString() + ')()');
  return { page: read(), worker, iframe };
})()`;

beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  koaServer = await Helpers.runKoaServer();
  koaServer.get('/ip', ctx => {
    // some lookup services end their answer with a newline
    ctx.body = '203.0.113.7\n';
  });
});
afterAll(Helpers.afterAll);
afterEach(async () => {
  vi.restoreAllMocks();
  BrowserEmulator.geoIpResolver = originalResolver;
  BrowserEmulator.geoIpLookupTimeoutMs = originalTimeoutMs;
  await Helpers.afterEach();
});

function useResolver(lookup: IGeoIpResolver['lookup']): ReturnType<typeof vi.fn> {
  const mock = vi.fn(lookup);
  BrowserEmulator.geoIpResolver = { lookup: mock };
  return mock;
}

describe('timezone from the public IP of a session', () => {
  it('uses the host timezone when no resolver is configured', async () => {
    BrowserEmulator.geoIpResolver = null;
    const agent = pool.createAgent({ logger });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    await page.goto(koaServer.baseUrl);
    expect(agent.emulationProfile.timezoneId).toBe(hostTimezoneId);
    const result = await page.evaluate<any>(readTimezones);
    expect(result.page.timezone).toBe(hostTimezoneId);
  });

  it('looks up the public IP of the host and applies its timezone everywhere', async () => {
    const lookup = useResolver(() => ({ timezoneId: geoTimezoneId, countryCode: 'JP' }));
    const agent = pool.createAgent({
      logger,
      options: { upstreamProxyIpMask: { ipLookupService: `${koaServer.baseUrl}/ip` } },
    });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    await page.goto(koaServer.baseUrl);

    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith('203.0.113.7');
    expect(agent.emulationProfile.timezoneId).toBe(geoTimezoneId);

    const result = await page.evaluate<any>(readTimezones);
    expect(result.page.timezone).toBe(geoTimezoneId);
    expect(result.worker).toEqual(result.page);
    expect(result.iframe).toEqual(result.page);
    if (geoTimezoneId === 'Asia/Tokyo') expect(result.page.offset).toBe(-540);
  });

  it('uses the exit IP of an upstream proxy', async () => {
    const lookup = useResolver(() => ({ timezoneId: geoTimezoneId }));
    const proxy = await startProxy();
    const proxyPort = (proxy.address() as AddressInfo).port;
    const agent = pool.createAgent({
      logger,
      options: {
        upstreamProxyUrl: `http://localhost:${proxyPort}`,
        upstreamProxyIpMask: { publicIp: '203.0.113.7', proxyIp: '198.51.100.9' },
      },
    });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    await page.goto(koaServer.baseUrl);

    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith('198.51.100.9');
    const result = await page.evaluate<any>(readTimezones);
    expect(result.page.timezone).toBe(geoTimezoneId);
  });

  it('looks up the exit IP through the upstream proxy when it is not known', async () => {
    const lookup = useResolver(() => ({ timezoneId: geoTimezoneId }));
    const proxy = await startProxy();
    const proxyPort = (proxy.address() as AddressInfo).port;
    let proxiedRequests = 0;
    proxy.on('connect', () => {
      proxiedRequests += 1;
    });
    proxy.on('request', () => {
      proxiedRequests += 1;
    });
    // a lookup through an http proxy is made over https
    const ipLookupService = await Helpers.runHttpsServer((req, res) => res.end('203.0.113.7\n'));
    const agent = pool.createAgent({
      logger,
      options: {
        upstreamProxyUrl: `http://localhost:${proxyPort}`,
        upstreamProxyIpMask: {
          ipLookupService: `${ipLookupService.baseUrl}/ip`,
          publicIp: '198.51.100.200',
        },
      },
    });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    expect(proxiedRequests).toBeGreaterThanOrEqual(1);
    expect(lookup).toHaveBeenCalledWith('203.0.113.7');
    await page.goto(koaServer.baseUrl);
    const result = await page.evaluate<any>(readTimezones);
    expect(result.page.timezone).toBe(geoTimezoneId);
  });

  it('keeps a timezone chosen by the caller', async () => {
    const lookup = useResolver(() => ({ timezoneId: geoTimezoneId }));
    const agent = pool.createAgent({
      logger,
      options: {
        timezoneId: 'America/Los_Angeles',
        upstreamProxyIpMask: { publicIp: '203.0.113.7' },
      },
    });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    await page.goto(koaServer.baseUrl);

    expect(lookup).not.toHaveBeenCalled();
    expect(agent.emulationProfile.timezoneId).toBe('America/Los_Angeles');
    const result = await page.evaluate<any>(readTimezones);
    expect(result.page.timezone).toBe('America/Los_Angeles');
  });

  it.each([
    ['the lookup fails', () => Promise.reject(new Error('database is missing'))],
    ['the IP is not in the database', () => null],
    ['the location has no timezone', () => ({ countryCode: 'US' })],
    ['the timezone is not a real one', () => ({ timezoneId: 'Mars/Olympus_Mons' })],
  ] as [string, IGeoIpResolver['lookup']][])(
    'falls back to the host timezone with a warning when %s',
    async (_name, lookupFn) => {
      const lookup = useResolver(lookupFn);
      const agent = pool.createAgent({
        logger,
        options: { upstreamProxyIpMask: { publicIp: '203.0.113.7' } },
      });
      Helpers.needsClosing.push(agent);
      const emulator = agent.plugins.instances[0] as BrowserEmulator;
      const warn = vi.spyOn(emulator.logger, 'warn');

      const page = await agent.newPage();
      await page.goto(koaServer.baseUrl);

      expect(lookup).toHaveBeenCalledTimes(1);
      const warnings = warn.mock.calls.filter(([message]) =>
        String(message).startsWith('Could not find a timezone'),
      );
      expect(warnings).toHaveLength(1);
      expect(agent.emulationProfile.timezoneId).toBe(hostTimezoneId);
      const result = await page.evaluate<any>(readTimezones);
      expect(result.page.timezone).toBe(hostTimezoneId);
    },
  );

  it('does not hold up a session when the lookup never answers', async () => {
    BrowserEmulator.geoIpLookupTimeoutMs = 100;
    useResolver(() => new Promise(() => null));
    const agent = pool.createAgent({
      logger,
      options: { upstreamProxyIpMask: { publicIp: '203.0.113.7' } },
    });
    Helpers.needsClosing.push(agent);

    const startedAt = Date.now();
    const page = await agent.newPage();
    await page.goto(koaServer.baseUrl);
    expect(Date.now() - startedAt).toBeLessThan(10e3);
    const result = await page.evaluate<any>(readTimezones);
    expect(result.page.timezone).toBe(hostTimezoneId);
  });
});

async function startProxy(): Promise<http.Server> {
  const server = http.createServer();
  const proxy = createProxy(server);
  proxy.authenticate = Helpers.isLocalProxyRequest;
  await new Promise<void>(resolve => {
    proxy.listen(0, resolve);
  });
  proxy.unref();
  Helpers.needsClosing.push({
    close(): void {
      server.close();
    },
  });
  return proxy;
}
