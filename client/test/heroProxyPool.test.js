"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_testing_1 = require("@stag-org/hero-testing");
const index_1 = require("../index");
const ProxyPool_1 = require("../lib/ProxyPool");
const _MockConnectionToCore_1 = require("./_MockConnectionToCore");
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
function codedError(name, message, extras) {
    const error = new Error(message);
    error.name = name;
    Object.assign(error, extras);
    return error;
}
const proxyConnectError = () => codedError('HttpProxyConnectError', 'Http Proxy Connect Error dial failed', {
    code: 'ERR_UPSTREAM_PROXY_CONNECT',
});
function createConnection(errors = {}) {
    return new _MockConnectionToCore_1.default(payload => {
        if (payload.command === 'Core.createSession') {
            if (errors.createSession)
                return { responseId: payload.messageId, data: errors.createSession() };
            return { responseId: payload.messageId, data: { tabId: 'tab-id', sessionId: 'session-id' } };
        }
        if (payload.command === 'Tab.goto' && errors.goto) {
            return { responseId: payload.messageId, data: errors.goto() };
        }
        return { responseId: payload.messageId, data: {} };
    });
}
function createSessionOptions(connection) {
    return connection.outgoingSpy.mock.calls.find(x => x[0].command === 'Core.createSession')[0]
        .args[0];
}
class RecordingProvider {
    constructor(exitCheck) {
        this.exitCheck = exitCheck;
        this.outcomes = [];
        this.released = 0;
        this.verified = 0;
    }
    acquire() {
        return Promise.resolve({
            url: 'http://user:hunter2@proxy.test:8000',
            name: 'http://user@proxy.test:8000',
            tags: {},
            exitCheck: this.exitCheck,
            report: outcome => this.outcomes.push(outcome),
            release: () => (this.released += 1),
            exitVerified: () => (this.verified += 1),
        });
    }
}
describe('Hero with a proxy pool', () => {
    it('leases a proxy for the session and returns it as ok when the session closes', async () => {
        const pool = new ProxyPool_1.default({ proxies: ['http://user:hunter2@proxy.test:8000'] });
        const connectionToCore = createConnection();
        const hero = new index_1.default({ connectionToCore, upstreamProxyUrl: pool });
        await hero.connect();
        expect(createSessionOptions(connectionToCore).upstreamProxyUrl).toBe('http://user:hunter2@proxy.test:8000');
        expect(pool.stats()[0]).toMatchObject({ activeSessions: 1, leases: 1 });
        const lease = await hero.upstreamProxyLease;
        expect(lease.name).toBe('http://user@proxy.test:8000');
        await hero.close();
        expect(pool.stats()[0]).toMatchObject({ activeSessions: 0, successes: 1 });
    });
    it('passes tags and a sticky key to the pool', async () => {
        const pool = new ProxyPool_1.default({
            proxies: [
                { url: 'http://a.test:1', tags: { country: 'US' } },
                { url: 'http://b.test:2', tags: { country: 'DE' } },
            ],
        });
        const acquire = jest.spyOn(pool, 'acquire');
        const connectionToCore = createConnection();
        const hero = new index_1.default({
            connectionToCore,
            upstreamProxyUrl: { pool, tags: { country: 'DE' }, stickyKey: 'account-7' },
        });
        await hero.connect();
        expect(acquire).toHaveBeenCalledWith({ tags: { country: 'DE' }, stickyKey: 'account-7' });
        expect(createSessionOptions(connectionToCore).upstreamProxyUrl).toBe('http://b.test:2');
        await hero.close();
    });
    it('still takes a plain url', async () => {
        const connectionToCore = createConnection();
        const hero = new index_1.default({ connectionToCore, upstreamProxyUrl: 'socks5://proxy.test:1080' });
        await hero.connect();
        expect(createSessionOptions(connectionToCore).upstreamProxyUrl).toBe('socks5://proxy.test:1080');
        await expect(hero.upstreamProxyLease).resolves.toBeNull();
        await hero.close();
    });
    it('reports a proxy that failed the session at creation', async () => {
        const provider = new RecordingProvider();
        const connectionToCore = createConnection({ createSession: proxyConnectError });
        const hero = new index_1.default({ connectionToCore, upstreamProxyUrl: provider });
        await expect(hero.connect()).rejects.toMatchObject({ code: 'ERR_UPSTREAM_PROXY_CONNECT' });
        await hero.close();
        expect(provider.outcomes).toEqual(['proxy-error']);
        expect(provider.released).toBe(1);
    });
    it('reports a proxy failure during the session once, and no ok at close', async () => {
        const provider = new RecordingProvider();
        const connectionToCore = createConnection({ goto: proxyConnectError });
        const hero = new index_1.default({ connectionToCore, upstreamProxyUrl: provider });
        await expect(hero.goto('https://example.org')).rejects.toMatchObject({
            code: 'ERR_UPSTREAM_PROXY_CONNECT',
        });
        await expect(hero.goto('https://example.org')).rejects.toThrow();
        await hero.close();
        expect(provider.outcomes).toEqual(['proxy-error']);
        expect(provider.released).toBe(1);
    });
    it('does not blame the proxy for other errors', async () => {
        const provider = new RecordingProvider();
        const connectionToCore = createConnection({
            goto: () => new Error('net::ERR_NAME_NOT_RESOLVED'),
        });
        const hero = new index_1.default({ connectionToCore, upstreamProxyUrl: provider });
        await expect(hero.goto('https://example.org')).rejects.toThrow('ERR_NAME_NOT_RESOLVED');
        await hero.close();
        expect(provider.outcomes).toEqual(['ok']);
    });
    it('keeps what the caller reported', async () => {
        const provider = new RecordingProvider();
        const hero = new index_1.default({ connectionToCore: createConnection(), upstreamProxyUrl: provider });
        (await hero.upstreamProxyLease).report('blocked');
        await hero.close();
        expect(provider.outcomes).toEqual(['blocked']);
    });
    it('asks Core for the exit check and reports a mismatch', async () => {
        const provider = new RecordingProvider({ countryCode: 'US' });
        const connectionToCore = createConnection({
            createSession: () => codedError('UpstreamProxyExitError', 'The proxy exits in DE, not US', {
                code: 'ERR_UPSTREAM_PROXY_EXIT',
                reason: 'country-mismatch',
            }),
        });
        const hero = new index_1.default({ connectionToCore, upstreamProxyUrl: provider });
        await expect(hero.connect()).rejects.toMatchObject({ reason: 'country-mismatch' });
        expect(createSessionOptions(connectionToCore).upstreamProxyExitCheck).toEqual({
            countryCode: 'US',
        });
        expect(provider.outcomes).toEqual(['exit-mismatch']);
        expect(provider.verified).toBe(0);
        await hero.close();
    });
    it('tells the provider when a session passed its exit check', async () => {
        const provider = new RecordingProvider({ countryCode: 'US' });
        const hero = new index_1.default({ connectionToCore: createConnection(), upstreamProxyUrl: provider });
        await hero.connect();
        expect(provider.verified).toBe(1);
        await hero.close();
    });
    it('rejects an upstreamProxyUrl it does not understand', () => {
        expect(() => new index_1.default({ upstreamProxyUrl: { foo: 1 } })).toThrow('upstreamProxyUrl must be a url, a proxy pool');
    });
});
//# sourceMappingURL=heroProxyPool.test.js.map