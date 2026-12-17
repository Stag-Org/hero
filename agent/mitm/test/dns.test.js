"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const env_1 = require("@stag-org/unblocked-agent/env"); // eslint-disable-line import/no-extraneous-dependencies
const dns_1 = require("dns");
const RequestSession_1 = require("../handlers/RequestSession");
const Dns_1 = require("../lib/Dns");
const DnsOverTlsSocket_1 = require("../lib/DnsOverTlsSocket");
const LocalDnsOverTlsServer_1 = require("./LocalDnsOverTlsServer");
const CloudFlare = {
    host: '1.1.1.1',
    servername: 'cloudflare-dns.com',
};
const Google = {
    host: '8.8.8.8',
    servername: 'dns.google',
};
const Google2 = {
    host: '8.8.4.4',
    servername: 'dns.google',
};
const Quad9 = {
    host: '9.9.9.9',
    servername: 'dns.quad9.net',
};
// eslint-disable-next-line @typescript-eslint/naming-convention
const Quad9_2 = {
    host: '149.112.112.112',
    servername: 'dns.quad9.net',
};
const OpenDns = {
    host: '208.67.222.222',
    servername: 'dns.opendns.com',
};
const OpenDns2 = {
    host: '208.67.220.220',
    servername: 'dns.opendns.com',
};
class CustomPlugin {
    onTlsConfiguration(settings) {
        settings.tlsClientHelloId = env_1.default.defaultChromeId.replace('-0', '');
    }
    onDnsConfiguration(settings) {
        settings.dnsOverTlsConnection = localResolver.dnsOverTlsConnection;
    }
}
CustomPlugin.id = 'test';
// lookups go to a local DNS-over-TLS resolver (#119); only the "public resolvers" tests use real ones
let localResolver;
let dns;
let requestSession;
beforeAll(async () => {
    localResolver = await LocalDnsOverTlsServer_1.default.start();
    requestSession = new RequestSession_1.default('dns.test', new CustomPlugin(), unblocked_agent_testing_1.TestLogger.forTest(module));
    unblocked_agent_testing_1.Helpers.onClose(() => requestSession.close(), true);
    dns = new Dns_1.Dns(requestSession);
});
afterAll(() => {
    dns.close();
    return unblocked_agent_testing_1.Helpers.afterAll();
});
describe('public resolvers', () => {
    beforeEach(() => {
        unblocked_agent_testing_1.TestLogger.testNumber += 1;
    });
    // interop checks: Hero's DNS-over-TLS client against each public resolver it's commonly configured with
    unblocked_agent_testing_1.networkTest.each([OpenDns, OpenDns2, CloudFlare, Google, Google2, Quad9, Quad9_2])('should be able to look up records with $servername ($host) and reuse the socket', async (dnsOverTlsConnection) => {
        const socket = new DnsOverTlsSocket_1.default({ dnsOverTlsConnection }, requestSession);
        try {
            const response = await socket.lookupARecords('ulixee.org');
            expect(response.answers.length).toBeGreaterThanOrEqual(1);
            const response2 = await socket.lookupARecords('ulixee.org');
            expect(response2.answers.length).toBeGreaterThanOrEqual(1);
        }
        finally {
            socket.close();
        }
    });
});
describe('basic', () => {
    beforeEach(() => {
        unblocked_agent_testing_1.TestLogger.testNumber += 1;
    });
    test('should cache and round robin results', async () => {
        // the local resolver gives names starting with "several." three A records
        const domain = 'several.round-robin.test';
        const spy = jest.spyOn(dns, 'lookupDnsEntry');
        const ip = await dns.lookupIp(domain);
        expect(ip).toBeTruthy();
        expect(Dns_1.Dns.dnsEntries.get(domain).isResolved).toBeTruthy();
        const cached = await Dns_1.Dns.dnsEntries.get(domain).promise;
        expect(cached.aRecords).toHaveLength(3);
        const ip2 = await dns.lookupIp(domain);
        expect(ip2).toBeTruthy();
        // should round robin
        expect(ip).not.toBe(ip2);
        expect(spy).toHaveBeenCalledTimes(1);
    });
    test('should lookup in the local machine if not found in DoT', async () => {
        const lookupSpy = jest.spyOn(dns_1.promises, 'lookup').mockImplementationOnce(async () => {
            return [
                {
                    address: '127.0.0.1',
                    family: 4,
                },
            ];
        });
        // the local resolver answers NXDOMAIN for names starting with "nxdomain."
        const domain = 'nxdomain.double-agent.collect';
        const systemLookupSpy = jest.spyOn(dns, 'systemLookup');
        const ip = await dns.lookupIp(domain);
        expect(ip).toBeTruthy();
        expect(Dns_1.Dns.dnsEntries.get(domain).isResolved).toBeTruthy();
        const cached = await Dns_1.Dns.dnsEntries.get(domain).promise;
        expect(cached.aRecords).toHaveLength(1);
        expect(lookupSpy).toHaveBeenCalledTimes(1);
        expect(systemLookupSpy).toHaveBeenCalledTimes(1);
    });
    test('should properly expose errors if nothing is found', async () => {
        // the system resolver doesn't know the name either
        const lookupSpy = jest
            .spyOn(dns_1.promises, 'lookup')
            .mockClear()
            .mockImplementationOnce(async () => {
            throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
        });
        const dotLookup = jest
            .spyOn(dns, 'lookupDnsEntry')
            .mockClear()
            .mockImplementationOnce(() => {
            throw new Error('Not found');
        });
        const systemLookupSpy = jest.spyOn(dns, 'systemLookup').mockClear();
        let unhandledErrorCalled = false;
        const handler = () => {
            unhandledErrorCalled = true;
        };
        process.once('unhandledRejection', handler);
        await expect(dns.lookupIp('not-real-123423423443433434343-fake-domain.com')).rejects.toThrow('Not found');
        await new Promise(resolve => setTimeout(resolve, 100));
        expect(unhandledErrorCalled).toBe(false);
        expect(dotLookup).toHaveBeenCalledTimes(1);
        expect(lookupSpy).toHaveBeenCalledTimes(1);
        expect(systemLookupSpy).toHaveBeenCalledTimes(1);
        process.off('unhandledRejection', handler);
    });
});
//# sourceMappingURL=dns.test.js.map