import { Helpers, networkTest, TestLogger } from '@stag-org/unblocked-agent-testing';
import AgentEnv from '@stag-org/unblocked-agent/env'; // eslint-disable-line import/no-extraneous-dependencies
import { INetworkHooks } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import ITlsSettings from '@stag-org/unblocked-specification/agent/net/ITlsSettings';
import { LookupAddress, promises as nodeDns } from 'dns';
import RequestSession from '../handlers/RequestSession';
import { Dns } from '../lib/Dns';
import DnsOverTlsSocket from '../lib/DnsOverTlsSocket';
import LocalDnsOverTlsServer from './LocalDnsOverTlsServer';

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

class CustomPlugin implements INetworkHooks {
  static id = 'test';

  onTlsConfiguration(settings: ITlsSettings): void {
    settings.tlsClientHelloId = AgentEnv.defaultChromeId!.replace('-0', '');
  }

  onDnsConfiguration(settings: IDnsSettings): void {
    settings.dnsOverTlsConnection = localResolver.dnsOverTlsConnection;
  }
}

// lookups go to a local DNS-over-TLS resolver (#119); only the "public resolvers" tests use real ones
let localResolver: LocalDnsOverTlsServer;
let dns: Dns;
let requestSession: RequestSession;
beforeAll(async () => {
  localResolver = await LocalDnsOverTlsServer.start();
  requestSession = new RequestSession('dns.test', new CustomPlugin(), TestLogger.forTest(module));
  Helpers.onClose(() => requestSession.close(), true);
  dns = new Dns(requestSession);
});

afterAll(() => {
  dns.close();
  return Helpers.afterAll();
});

describe('public resolvers', () => {
  beforeEach(() => {
    TestLogger.testNumber += 1;
  });

  // interop checks: Hero's DNS-over-TLS client against each public resolver it's commonly configured with
  networkTest.each([OpenDns, OpenDns2, CloudFlare, Google, Google2, Quad9, Quad9_2])(
    'should be able to look up records with $servername ($host) and reuse the socket',
    async dnsOverTlsConnection => {
      const socket = new DnsOverTlsSocket({ dnsOverTlsConnection }, requestSession);
      try {
        const response = await socket.lookupARecords('ulixee.org');
        expect(response.answers.length).toBeGreaterThanOrEqual(1);
        const response2 = await socket.lookupARecords('ulixee.org');
        expect(response2.answers.length).toBeGreaterThanOrEqual(1);
      } finally {
        socket.close();
      }
    },
  );
});

describe('basic', () => {
  beforeEach(() => {
    TestLogger.testNumber += 1;
  });
  test('should cache and round robin results', async () => {
    // the local resolver gives names starting with "several." three A records
    const domain = 'several.round-robin.test';
    const spy = jest.spyOn<any, any>(dns, 'lookupDnsEntry');
    const ip = await dns.lookupIp(domain);
    expect(ip).toBeTruthy();
    expect(Dns.dnsEntries.get(domain)!.isResolved).toBeTruthy();

    const cached = await Dns.dnsEntries.get(domain)!.promise;
    expect(cached.aRecords).toHaveLength(3);

    const ip2 = await dns.lookupIp(domain);
    expect(ip2).toBeTruthy();
    // should round robin
    expect(ip).not.toBe(ip2);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test('should lookup in the local machine if not found in DoT', async () => {
    const lookupSpy = jest.spyOn(nodeDns, 'lookup').mockImplementationOnce(async () => {
      return [
        <LookupAddress>{
          address: '127.0.0.1',
          family: 4,
        },
      ] as any;
    });
    // the local resolver answers NXDOMAIN for names starting with "nxdomain."
    const domain = 'nxdomain.double-agent.collect';
    const systemLookupSpy = jest.spyOn<any, any>(dns, 'systemLookup');

    const ip = await dns.lookupIp(domain);
    expect(ip).toBeTruthy();
    expect(Dns.dnsEntries.get(domain)!.isResolved).toBeTruthy();

    const cached = await Dns.dnsEntries.get(domain)!.promise;
    expect(cached.aRecords).toHaveLength(1);
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(systemLookupSpy).toHaveBeenCalledTimes(1);
  });

  test('should properly expose errors if nothing is found', async () => {
    // the system resolver doesn't know the name either
    const lookupSpy = jest
      .spyOn(nodeDns, 'lookup')
      .mockClear()
      .mockImplementationOnce(async () => {
        throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
      });
    const dotLookup = jest
      .spyOn<any, any>(dns, 'lookupDnsEntry')
      .mockClear()
      .mockImplementationOnce(() => {
        throw new Error('Not found');
      });
    const systemLookupSpy = jest.spyOn<any, any>(dns, 'systemLookup').mockClear();

    let unhandledErrorCalled = false;
    const handler = () => {
      unhandledErrorCalled = true;
    };
    process.once('unhandledRejection', handler);

    await expect(dns.lookupIp('not-real-123423423443433434343-fake-domain.com')).rejects.toThrow(
      'Not found',
    );

    await new Promise(resolve => setTimeout(resolve, 100));
    expect(unhandledErrorCalled).toBe(false);
    expect(dotLookup).toHaveBeenCalledTimes(1);
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(systemLookupSpy).toHaveBeenCalledTimes(1);
    process.off('unhandledRejection', handler);
  });
});
