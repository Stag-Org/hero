import * as http from 'http';
import * as net from 'net';
import { AddressInfo } from 'net';
import { createProxy } from 'proxy';
import Core from '@stag-org/hero-core';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import { ProxyPool } from '@stag-org/hero';
import { LogEvents } from '@stag-org/commons/lib/Logger';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';

let koaServer: ITestKoaServer;
let workingProxyUrl: string;
let deadProxyUrl: string;
const password = 'hunter2-not-in-logs';

beforeAll(async () => {
  const core = new Core();
  Helpers.onClose(core.close, true);
  koaServer = await Helpers.runKoaServer();
  koaServer.get('/pool', ctx => {
    ctx.body = '<html><body>through the pool</body></html>';
  });

  const server = http.createServer();
  const proxy = createProxy(server);
  // the proxy package checks credentials with this hook
  (proxy as any).authenticate = (req: http.IncomingMessage) =>
    Helpers.isLocalProxyRequest(req) &&
    req.headers['proxy-authorization'] ===
      `Basic ${Buffer.from(`user:${password}`).toString('base64')}`;
  await new Promise<void>(resolve => proxy.listen(0, resolve));
  Helpers.onClose(() => new Promise<void>(resolve => server.close(() => resolve())), true);
  workingProxyUrl = `http://user:${password}@127.0.0.1:${(proxy.address() as AddressInfo).port}`;

  // a port nothing listens on: the proxy refuses connections
  const closed = net.createServer();
  await new Promise<void>(resolve => closed.listen(0, resolve));
  const closedPort = (closed.address() as AddressInfo).port;
  await new Promise(resolve => closed.close(resolve));
  deadProxyUrl = `http://user:${password}@127.0.0.1:${closedPort}`;
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

describe('ProxyPool with Hero', () => {
  it('moves sessions off a proxy that refuses connections', async () => {
    const logs: string[] = [];
    const subscription = LogEvents.subscribe(entry => {
      logs.push(TypeSerializer.stringify(entry));
    });
    Helpers.onClose(() => LogEvents.unsubscribe(subscription));

    const pool = new ProxyPool({
      proxies: [
        { url: deadProxyUrl, name: 'dead' },
        { url: workingProxyUrl, name: 'working' },
      ],
      failureThreshold: 1,
    });
    Helpers.onClose(() => pool.close());
    const events: any[] = [];
    pool.on('retired', x => events.push(x));

    const results: { proxy: string; ok: boolean; code?: string }[] = [];
    for (let i = 0; i < 4; i += 1) {
      const hero = new Hero({
        upstreamProxyUrl: pool,
        upstreamProxyIpMask: { publicIp: '203.0.113.1', proxyIp: '198.51.100.1' },
      });
      Helpers.needsClosing.push(hero);
      const lease = await hero.upstreamProxyLease;
      try {
        await hero.goto(`${koaServer.baseUrl}/pool`, { timeoutMs: 20e3 });
        expect(await hero.document.body.textContent).toBe('through the pool');
        results.push({ proxy: lease!.name, ok: true });
      } catch (error) {
        results.push({
          proxy: lease!.name,
          ok: false,
          code: (error as NodeJS.ErrnoException).code,
        });
      }
      await hero.close();
    }

    expect(results).toEqual([
      { proxy: 'dead', ok: false, code: 'ERR_UPSTREAM_PROXY_CONNECT' },
      { proxy: 'working', ok: true },
      { proxy: 'working', ok: true },
      { proxy: 'working', ok: true },
    ]);
    expect(events).toMatchObject([{ proxy: 'dead', reason: 'proxy-error' }]);
    expect(pool.stats()).toMatchObject([
      { name: 'dead', state: 'resting', proxyErrors: 1, activeSessions: 0 },
      { name: 'working', state: 'available', successes: 3, activeSessions: 0 },
    ]);

    expect(logs.length).toBeGreaterThan(0);
    expect(logs.filter(x => x.includes(password))).toEqual([]);
  });

  it('gives a proxy failure a stable code on a plain upstreamProxyUrl too', async () => {
    const hero = new Hero({
      upstreamProxyUrl: deadProxyUrl.replace('http:', 'socks5:'),
      upstreamProxyIpMask: { publicIp: '203.0.113.1', proxyIp: '198.51.100.1' },
    });
    Helpers.needsClosing.push(hero);
    await expect(hero.goto(`${koaServer.baseUrl}/pool`)).rejects.toMatchObject({
      name: 'Socks5ProxyConnectError',
      code: 'ERR_UPSTREAM_PROXY_CONNECT',
    });
  });

  it('keeps a website error out of the proxy errors', async () => {
    koaServer.get('/gateway-timeout', ctx => {
      ctx.status = 504;
    });
    const hero = new Hero({
      upstreamProxyUrl: workingProxyUrl,
      upstreamProxyIpMask: { publicIp: '203.0.113.1', proxyIp: '198.51.100.1' },
    });
    Helpers.needsClosing.push(hero);
    const error = await hero.goto(`${koaServer.baseUrl}/gateway-timeout`).catch(x => x);
    expect(error?.code).toBeUndefined();
  });
});
