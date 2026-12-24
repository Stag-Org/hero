import { AddressInfo } from 'node:net';
import * as http from 'http';
import * as net from 'net';
import { createProxy } from 'proxy';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import BrowserEmulator from '../index';
import { IGeoIpResolver } from '../lib/GeoIp';

let koaServer: ITestKoaServer;
let ipLookupServiceUrl: string;
let pool: Pool;
let proxyUrl: string;
let proxiedRequests = 0;
let ipLookups = 0;

const logger = TestLogger.forTest(module);
const originalResolver = BrowserEmulator.geoIpResolver;

beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  koaServer = await Helpers.runKoaServer();
  // a lookup through an http proxy is made over https
  const ipLookupService = await Helpers.runHttpsServer((req, res) => {
    ipLookups += 1;
    res.end('203.0.113.7');
  }, true);
  ipLookupServiceUrl = `${ipLookupService.baseUrl}/ip`;

  const server = http.createServer();
  const proxy = createProxy(server);
  proxy.authenticate = Helpers.isLocalProxyRequest;
  proxy.on('connect', () => (proxiedRequests += 1));
  proxy.on('request', () => (proxiedRequests += 1));
  await new Promise<void>(resolve => proxy.listen(0, resolve));
  proxy.unref();
  Helpers.onClose(() => {
    server.close();
  }, true);
  proxyUrl = `http://localhost:${(proxy.address() as AddressInfo).port}`;
});
afterAll(Helpers.afterAll);
afterEach(async () => {
  BrowserEmulator.geoIpResolver = originalResolver;
  proxiedRequests = 0;
  ipLookups = 0;
  await Helpers.afterEach();
});

function useResolver(lookup: IGeoIpResolver['lookup']): ReturnType<typeof vi.fn> {
  const mock = vi.fn(lookup);
  BrowserEmulator.geoIpResolver = { lookup: mock };
  return mock;
}

function createAgent(options: any) {
  const agent = pool.createAgent({
    logger,
    options: {
      upstreamProxyUrl: proxyUrl,
      upstreamProxyIpMask: {
        ipLookupService: ipLookupServiceUrl,
        publicIp: '198.51.100.200',
      },
      ...options,
    },
  });
  Helpers.needsClosing.push(agent);
  return agent;
}

describe('upstreamProxyExitCheck', () => {
  it('opens the session when the proxy exits where expected', async () => {
    const lookup = useResolver(() => ({ countryCode: 'JP', timezoneId: 'Asia/Tokyo' }));
    const agent = createAgent({ upstreamProxyExitCheck: { countryCode: 'jp' } });
    const page = await agent.newPage();
    expect(lookup).toHaveBeenCalledWith('203.0.113.7');
    // the exit IP is looked up once, through the proxy, for both the check and the timezone
    expect(ipLookups).toBe(1);
    expect(proxiedRequests).toBeGreaterThanOrEqual(1);
    await page.goto(koaServer.baseUrl);
  });

  it('fails the session before any page when the country differs', async () => {
    useResolver(() => ({ countryCode: 'DE' }));
    const agent = createAgent({ upstreamProxyExitCheck: { countryCode: 'US' } });
    await expect(agent.newPage()).rejects.toMatchObject({
      code: 'ERR_UPSTREAM_PROXY_EXIT',
      reason: 'country-mismatch',
      exitIp: '203.0.113.7',
      exitCountryCode: 'DE',
      message: expect.stringContaining('exits in DE, not US'),
    });
  });

  it('fails a session whose proxy exits from a hosting network', async () => {
    useResolver(() => ({
      countryCode: 'US',
      asn: 16509,
      asOrganization: 'AMAZON-02',
      isHostingNetwork: true,
    }));
    const agent = createAgent({
      upstreamProxyExitCheck: { countryCode: 'US', rejectHostingNetwork: true },
    });
    await expect(agent.newPage()).rejects.toMatchObject({
      code: 'ERR_UPSTREAM_PROXY_EXIT',
      reason: 'hosting-network',
      exitAsn: 16509,
      message: expect.stringContaining('AS16509 AMAZON-02'),
    });
  });

  it('passes a consumer network', async () => {
    useResolver(() => ({ asn: 7922, asOrganization: 'COMCAST-7922', isHostingNetwork: false }));
    const agent = createAgent({ upstreamProxyExitCheck: { rejectHostingNetwork: true } });
    await expect(agent.newPage()).resolves.toBeTruthy();
  });

  it('fails when the exit country is unknown', async () => {
    useResolver(() => null);
    const agent = createAgent({ upstreamProxyExitCheck: { countryCode: 'US' } });
    await expect(agent.newPage()).rejects.toMatchObject({ reason: 'lookup-failed' });
  });

  it('reports a proxy that cannot be reached as a proxy connect error', async () => {
    useResolver(() => ({ countryCode: 'US' }));
    const closed = net.createServer();
    await new Promise<void>(resolve => closed.listen(0, resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise(resolve => closed.close(resolve));

    const agent = createAgent({
      upstreamProxyUrl: `http://127.0.0.1:${port}`,
      upstreamProxyIpMask: {
        ipLookupService: ipLookupServiceUrl,
        publicIp: '198.51.100.200',
      },
      upstreamProxyExitCheck: { countryCode: 'US' },
    });
    await expect(agent.newPage()).rejects.toMatchObject({ code: 'ERR_UPSTREAM_PROXY_CONNECT' });
  });

  it('needs an IP database', async () => {
    BrowserEmulator.geoIpResolver = null;
    const agent = createAgent({ upstreamProxyExitCheck: { countryCode: 'US' } });
    await expect(agent.newPage()).rejects.toThrow('upstreamProxyExitCheck needs an IP database');
  });

  describe('a proxy that exits from the host IP', () => {
    const ipMask = (): any => ({
      ipLookupService: ipLookupServiceUrl,
      publicIp: '203.0.113.7',
    });

    it('fails the session', async () => {
      useResolver(() => ({ countryCode: 'US' }));
      const agent = createAgent({ upstreamProxyIpMask: ipMask() });
      await expect(agent.newPage()).rejects.toMatchObject({
        code: 'ERR_UPSTREAM_PROXY_EXIT',
        reason: 'host-ip',
        exitIp: '203.0.113.7',
      });
    });

    it('still runs the exit check', async () => {
      useResolver(() => ({ countryCode: 'DE' }));
      const agent = createAgent({
        upstreamProxyIpMask: ipMask(),
        upstreamProxyExitCheck: { countryCode: 'US' },
      });
      await expect(agent.newPage()).rejects.toMatchObject({
        code: 'ERR_UPSTREAM_PROXY_EXIT',
        reason: 'country-mismatch',
      });
    });
  });

  it('does nothing without a proxy', async () => {
    const lookup = useResolver(() => ({ countryCode: 'DE' }));
    const agent = pool.createAgent({
      logger,
      options: {
        upstreamProxyExitCheck: { countryCode: 'US' },
        upstreamProxyIpMask: { publicIp: '203.0.113.7' },
        timezoneId: 'Asia/Tokyo',
      },
    });
    Helpers.needsClosing.push(agent);
    await expect(agent.newPage()).resolves.toBeTruthy();
    expect(lookup).not.toHaveBeenCalled();
  });
});
