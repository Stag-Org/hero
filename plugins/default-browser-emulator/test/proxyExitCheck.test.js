"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http = require("http");
const net = require("net");
const proxy_1 = require("proxy");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const index_1 = require("../index");
let koaServer;
let pool;
let proxyUrl;
let proxiedRequests = 0;
let ipLookups = 0;
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
const originalResolver = index_1.default.geoIpResolver;
beforeEach(unblocked_agent_testing_1.Helpers.beforeEach);
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    koaServer = await unblocked_agent_testing_1.Helpers.runKoaServer();
    koaServer.get('/ip', ctx => {
        ipLookups += 1;
        ctx.body = '203.0.113.7';
    });
    const server = http.createServer();
    const proxy = (0, proxy_1.createProxy)(server);
    proxy.on('connect', () => (proxiedRequests += 1));
    proxy.on('request', () => (proxiedRequests += 1));
    await new Promise(resolve => proxy.listen(0, resolve));
    proxy.unref();
    unblocked_agent_testing_1.Helpers.onClose(() => {
        server.close();
    }, true);
    proxyUrl = `http://localhost:${proxy.address().port}`;
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(async () => {
    index_1.default.geoIpResolver = originalResolver;
    proxiedRequests = 0;
    ipLookups = 0;
    await unblocked_agent_testing_1.Helpers.afterEach();
});
function useResolver(lookup) {
    const mock = jest.fn(lookup);
    index_1.default.geoIpResolver = { lookup: mock };
    return mock;
}
function createAgent(options) {
    const agent = pool.createAgent({
        logger,
        options: {
            upstreamProxyUrl: proxyUrl,
            upstreamProxyIpMask: {
                ipLookupService: `${koaServer.baseUrl}/ip`,
                publicIp: '198.51.100.200',
            },
            ...options,
        },
    });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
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
        await new Promise(resolve => closed.listen(0, resolve));
        const port = closed.address().port;
        await new Promise(resolve => closed.close(resolve));
        const agent = createAgent({
            upstreamProxyUrl: `http://127.0.0.1:${port}`,
            upstreamProxyIpMask: {
                ipLookupService: `${koaServer.baseUrl}/ip`,
                publicIp: '198.51.100.200',
            },
            upstreamProxyExitCheck: { countryCode: 'US' },
        });
        await expect(agent.newPage()).rejects.toMatchObject({ code: 'ERR_UPSTREAM_PROXY_CONNECT' });
    });
    it('needs an IP database', async () => {
        index_1.default.geoIpResolver = null;
        const agent = createAgent({ upstreamProxyExitCheck: { countryCode: 'US' } });
        await expect(agent.newPage()).rejects.toThrow('upstreamProxyExitCheck needs an IP database');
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
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        await expect(agent.newPage()).resolves.toBeTruthy();
        expect(lookup).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=proxyExitCheck.test.js.map