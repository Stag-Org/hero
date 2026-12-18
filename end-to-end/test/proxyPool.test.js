"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http = require("http");
const net = require("net");
const proxy_1 = require("proxy");
const hero_core_1 = require("@stag-org/hero-core");
const hero_testing_1 = require("@stag-org/hero-testing");
const hero_1 = require("@stag-org/hero");
const Logger_1 = require("@stag-org/commons/lib/Logger");
const TypeSerializer_1 = require("@stag-org/commons/lib/TypeSerializer");
let koaServer;
let workingProxyUrl;
let deadProxyUrl;
const password = 'hunter2-not-in-logs';
beforeAll(async () => {
    const core = new hero_core_1.default();
    hero_testing_1.Helpers.onClose(core.close, true);
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/pool', ctx => {
        ctx.body = '<html><body>through the pool</body></html>';
    });
    const server = http.createServer();
    const proxy = (0, proxy_1.createProxy)(server);
    // the proxy package checks credentials with this hook
    proxy.authenticate = (req) => req.headers['proxy-authorization'] ===
        `Basic ${Buffer.from(`user:${password}`).toString('base64')}`;
    await new Promise(resolve => proxy.listen(0, resolve));
    hero_testing_1.Helpers.onClose(() => new Promise(resolve => server.close(() => resolve())), true);
    workingProxyUrl = `http://user:${password}@127.0.0.1:${proxy.address().port}`;
    // a port nothing listens on: the proxy refuses connections
    const closed = net.createServer();
    await new Promise(resolve => closed.listen(0, resolve));
    const closedPort = closed.address().port;
    await new Promise(resolve => closed.close(resolve));
    deadProxyUrl = `http://user:${password}@127.0.0.1:${closedPort}`;
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
describe('ProxyPool with Hero', () => {
    it('moves sessions off a proxy that refuses connections', async () => {
        const logs = [];
        const subscription = Logger_1.LogEvents.subscribe(entry => {
            logs.push(TypeSerializer_1.default.stringify(entry));
        });
        hero_testing_1.Helpers.onClose(() => Logger_1.LogEvents.unsubscribe(subscription));
        const pool = new hero_1.ProxyPool({
            proxies: [
                { url: deadProxyUrl, name: 'dead' },
                { url: workingProxyUrl, name: 'working' },
            ],
            failureThreshold: 1,
        });
        hero_testing_1.Helpers.onClose(() => pool.close());
        const events = [];
        pool.on('retired', x => events.push(x));
        const results = [];
        for (let i = 0; i < 4; i += 1) {
            const hero = new hero_testing_1.Hero({
                upstreamProxyUrl: pool,
                upstreamProxyIpMask: { publicIp: '203.0.113.1', proxyIp: '198.51.100.1' },
            });
            hero_testing_1.Helpers.needsClosing.push(hero);
            const lease = await hero.upstreamProxyLease;
            try {
                await hero.goto(`${koaServer.baseUrl}/pool`, { timeoutMs: 20e3 });
                expect(await hero.document.body.textContent).toBe('through the pool');
                results.push({ proxy: lease.name, ok: true });
            }
            catch (error) {
                results.push({
                    proxy: lease.name,
                    ok: false,
                    code: error.code,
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
        const hero = new hero_testing_1.Hero({
            upstreamProxyUrl: deadProxyUrl.replace('http:', 'socks5:'),
            upstreamProxyIpMask: { publicIp: '203.0.113.1', proxyIp: '198.51.100.1' },
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await expect(hero.goto(`${koaServer.baseUrl}/pool`)).rejects.toMatchObject({
            name: 'Socks5ProxyConnectError',
            code: 'ERR_UPSTREAM_PROXY_CONNECT',
        });
    });
    it('keeps a website error out of the proxy errors', async () => {
        koaServer.get('/gateway-timeout', ctx => {
            ctx.status = 504;
        });
        const hero = new hero_testing_1.Hero({
            upstreamProxyUrl: workingProxyUrl,
            upstreamProxyIpMask: { publicIp: '203.0.113.1', proxyIp: '198.51.100.1' },
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const error = await hero.goto(`${koaServer.baseUrl}/gateway-timeout`).catch(x => x);
        expect(error?.code).toBeUndefined();
    });
});
//# sourceMappingURL=proxyPool.test.js.map