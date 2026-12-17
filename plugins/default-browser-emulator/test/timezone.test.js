"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http = require("http");
const proxy_1 = require("proxy");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const index_1 = require("../index");
let koaServer;
let pool;
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
const hostTimezoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
// a timezone that is neither the host's nor UTC, so a pass can't be an accident
const geoTimezoneId = hostTimezoneId === 'Asia/Tokyo' ? 'America/Chicago' : 'Asia/Tokyo';
const originalResolver = index_1.default.geoIpResolver;
const originalTimeoutMs = index_1.default.geoIpLookupTimeoutMs;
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
beforeEach(unblocked_agent_testing_1.Helpers.beforeEach);
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    koaServer = await unblocked_agent_testing_1.Helpers.runKoaServer();
    koaServer.get('/ip', ctx => {
        // some lookup services end their answer with a newline
        ctx.body = '203.0.113.7\n';
    });
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(async () => {
    jest.restoreAllMocks();
    index_1.default.geoIpResolver = originalResolver;
    index_1.default.geoIpLookupTimeoutMs = originalTimeoutMs;
    await unblocked_agent_testing_1.Helpers.afterEach();
});
function useResolver(lookup) {
    const mock = jest.fn(lookup);
    index_1.default.geoIpResolver = { lookup: mock };
    return mock;
}
describe('timezone from the public IP of a session', () => {
    it('uses the host timezone when no resolver is configured', async () => {
        index_1.default.geoIpResolver = null;
        const agent = pool.createAgent({ logger });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        await page.goto(koaServer.baseUrl);
        expect(agent.emulationProfile.timezoneId).toBe(hostTimezoneId);
        const result = await page.evaluate(readTimezones);
        expect(result.page.timezone).toBe(hostTimezoneId);
    });
    it('looks up the public IP of the host and applies its timezone everywhere', async () => {
        const lookup = useResolver(() => ({ timezoneId: geoTimezoneId, countryCode: 'JP' }));
        const agent = pool.createAgent({
            logger,
            options: { upstreamProxyIpMask: { ipLookupService: `${koaServer.baseUrl}/ip` } },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        await page.goto(koaServer.baseUrl);
        expect(lookup).toHaveBeenCalledTimes(1);
        expect(lookup).toHaveBeenCalledWith('203.0.113.7');
        expect(agent.emulationProfile.timezoneId).toBe(geoTimezoneId);
        const result = await page.evaluate(readTimezones);
        expect(result.page.timezone).toBe(geoTimezoneId);
        expect(result.worker).toEqual(result.page);
        expect(result.iframe).toEqual(result.page);
        if (geoTimezoneId === 'Asia/Tokyo')
            expect(result.page.offset).toBe(-540);
    });
    it('uses the exit IP of an upstream proxy', async () => {
        const lookup = useResolver(() => ({ timezoneId: geoTimezoneId }));
        const proxy = await startProxy();
        const proxyPort = proxy.address().port;
        const agent = pool.createAgent({
            logger,
            options: {
                upstreamProxyUrl: `http://localhost:${proxyPort}`,
                upstreamProxyIpMask: { publicIp: '203.0.113.7', proxyIp: '198.51.100.9' },
            },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        await page.goto(koaServer.baseUrl);
        expect(lookup).toHaveBeenCalledTimes(1);
        expect(lookup).toHaveBeenCalledWith('198.51.100.9');
        const result = await page.evaluate(readTimezones);
        expect(result.page.timezone).toBe(geoTimezoneId);
    });
    it('looks up the exit IP through the upstream proxy when it is not known', async () => {
        const lookup = useResolver(() => ({ timezoneId: geoTimezoneId }));
        const proxy = await startProxy();
        const proxyPort = proxy.address().port;
        let proxiedRequests = 0;
        proxy.on('connect', () => {
            proxiedRequests += 1;
        });
        proxy.on('request', () => {
            proxiedRequests += 1;
        });
        const agent = pool.createAgent({
            logger,
            options: {
                upstreamProxyUrl: `http://localhost:${proxyPort}`,
                upstreamProxyIpMask: {
                    ipLookupService: `${koaServer.baseUrl}/ip`,
                    publicIp: '198.51.100.200',
                },
            },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        expect(proxiedRequests).toBeGreaterThanOrEqual(1);
        expect(lookup).toHaveBeenCalledWith('203.0.113.7');
        await page.goto(koaServer.baseUrl);
        const result = await page.evaluate(readTimezones);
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
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        await page.goto(koaServer.baseUrl);
        expect(lookup).not.toHaveBeenCalled();
        expect(agent.emulationProfile.timezoneId).toBe('America/Los_Angeles');
        const result = await page.evaluate(readTimezones);
        expect(result.page.timezone).toBe('America/Los_Angeles');
    });
    it.each([
        ['the lookup fails', () => Promise.reject(new Error('database is missing'))],
        ['the IP is not in the database', () => null],
        ['the location has no timezone', () => ({ countryCode: 'US' })],
        ['the timezone is not a real one', () => ({ timezoneId: 'Mars/Olympus_Mons' })],
    ])('falls back to the host timezone with a warning when %s', async (_name, lookupFn) => {
        const lookup = useResolver(lookupFn);
        const agent = pool.createAgent({
            logger,
            options: { upstreamProxyIpMask: { publicIp: '203.0.113.7' } },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const emulator = agent.plugins.instances[0];
        const warn = jest.spyOn(emulator.logger, 'warn');
        const page = await agent.newPage();
        await page.goto(koaServer.baseUrl);
        expect(lookup).toHaveBeenCalledTimes(1);
        const warnings = warn.mock.calls.filter(([message]) => String(message).startsWith('Could not find a timezone'));
        expect(warnings).toHaveLength(1);
        expect(agent.emulationProfile.timezoneId).toBe(hostTimezoneId);
        const result = await page.evaluate(readTimezones);
        expect(result.page.timezone).toBe(hostTimezoneId);
    });
    it('does not hold up a session when the lookup never answers', async () => {
        index_1.default.geoIpLookupTimeoutMs = 100;
        useResolver(() => new Promise(() => null));
        const agent = pool.createAgent({
            logger,
            options: { upstreamProxyIpMask: { publicIp: '203.0.113.7' } },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const startedAt = Date.now();
        const page = await agent.newPage();
        await page.goto(koaServer.baseUrl);
        expect(Date.now() - startedAt).toBeLessThan(10e3);
        const result = await page.evaluate(readTimezones);
        expect(result.page.timezone).toBe(hostTimezoneId);
    });
});
async function startProxy() {
    const server = http.createServer();
    const proxy = (0, proxy_1.createProxy)(server);
    await new Promise(resolve => {
        proxy.listen(0, resolve);
    });
    proxy.unref();
    unblocked_agent_testing_1.Helpers.needsClosing.push({
        close() {
            server.close();
        },
    });
    return proxy;
}
//# sourceMappingURL=timezone.test.js.map