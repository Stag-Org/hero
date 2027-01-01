import { Helpers } from '@stag-org/hero-testing';
import Hero from '../index';
import ProxyPool from '../lib/ProxyPool';
import MockConnectionToCore from './_MockConnectionToCore';
import { IProxyLease, IProxyOutcome, IProxyProvider } from '../interfaces/IProxyProvider';

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

function codedError(name: string, message: string, extras: Record<string, any>): Error {
  const error = new Error(message);
  error.name = name;
  Object.assign(error, extras);
  return error;
}

const proxyConnectError = (): Error =>
  codedError('HttpProxyConnectError', 'Http Proxy Connect Error dial failed', {
    code: 'ERR_UPSTREAM_PROXY_CONNECT',
  });

function createConnection(
  errors: { createSession?: () => Error; goto?: () => Error } = {},
): MockConnectionToCore {
  return new MockConnectionToCore(payload => {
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

function createSessionOptions(connection: MockConnectionToCore): any {
  return connection.outgoingSpy.mock.calls.find(x => x[0].command === 'Core.createSession')![0]
    .args[0];
}

class RecordingProvider implements IProxyProvider {
  outcomes: IProxyOutcome[] = [];
  released = 0;
  verified = 0;

  constructor(private readonly exitCheck?: IProxyLease['exitCheck']) {}

  acquire(): Promise<IProxyLease> {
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
    const pool = new ProxyPool({ proxies: ['http://user:hunter2@proxy.test:8000'] });
    const connectionToCore = createConnection();
    const hero = new Hero({ connectionToCore, upstreamProxyUrl: pool });
    await hero.connect();

    expect(createSessionOptions(connectionToCore).upstreamProxyUrl).toBe(
      'http://user:hunter2@proxy.test:8000',
    );
    expect(pool.stats()[0]).toMatchObject({ activeSessions: 1, leases: 1 });
    const lease = await hero.upstreamProxyLease;
    expect(lease!.name).toBe('http://user@proxy.test:8000');

    await hero.close();
    expect(pool.stats()[0]).toMatchObject({ activeSessions: 0, successes: 1 });
  });

  it('passes tags and a sticky key to the pool', async () => {
    const pool = new ProxyPool({
      proxies: [
        { url: 'http://a.test:1', tags: { country: 'US' } },
        { url: 'http://b.test:2', tags: { country: 'DE' } },
      ],
    });
    const acquire = vi.spyOn(pool, 'acquire');
    const connectionToCore = createConnection();
    const hero = new Hero({
      connectionToCore,
      upstreamProxyUrl: { pool, tags: { country: 'DE' }, stickyKey: 'account-7' },
    });
    await hero.connect();
    expect(acquire).toHaveBeenCalledWith({
      tags: { country: 'DE' },
      stickyKey: 'account-7',
      signal: expect.any(AbortSignal),
    });
    expect(createSessionOptions(connectionToCore).upstreamProxyUrl).toBe('http://b.test:2');
    await hero.close();
  });

  it('still takes a plain url', async () => {
    const connectionToCore = createConnection();
    const hero = new Hero({ connectionToCore, upstreamProxyUrl: 'socks5://proxy.test:1080' });
    await hero.connect();
    expect(createSessionOptions(connectionToCore).upstreamProxyUrl).toBe(
      'socks5://proxy.test:1080',
    );
    await expect(hero.upstreamProxyLease).resolves.toBeNull();
    await hero.close();
  });

  it('reports a proxy that failed the session at creation', async () => {
    const provider = new RecordingProvider();
    const connectionToCore = createConnection({ createSession: proxyConnectError });
    const hero = new Hero({ connectionToCore, upstreamProxyUrl: provider });
    await expect(hero.connect()).rejects.toMatchObject({ code: 'ERR_UPSTREAM_PROXY_CONNECT' });
    await hero.close();
    expect(provider.outcomes).toEqual(['proxy-error']);
    expect(provider.released).toBe(1);
  });

  it('reports a proxy failure during the session once, and no ok at close', async () => {
    const provider = new RecordingProvider();
    const connectionToCore = createConnection({ goto: proxyConnectError });
    const hero = new Hero({ connectionToCore, upstreamProxyUrl: provider });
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
    const hero = new Hero({ connectionToCore, upstreamProxyUrl: provider });
    await expect(hero.goto('https://example.org')).rejects.toThrow('ERR_NAME_NOT_RESOLVED');
    await hero.close();
    expect(provider.outcomes).toEqual(['ok']);
  });

  it('keeps what the caller reported', async () => {
    const provider = new RecordingProvider();
    const hero = new Hero({ connectionToCore: createConnection(), upstreamProxyUrl: provider });
    (await hero.upstreamProxyLease)!.report('blocked');
    await hero.close();
    expect(provider.outcomes).toEqual(['blocked']);
  });

  it('asks Core for the exit check and reports a mismatch', async () => {
    const provider = new RecordingProvider({ countryCode: 'US' });
    const connectionToCore = createConnection({
      createSession: () =>
        codedError('UpstreamProxyExitError', 'The proxy exits in DE, not US', {
          code: 'ERR_UPSTREAM_PROXY_EXIT',
          reason: 'country-mismatch',
        }),
    });
    const hero = new Hero({ connectionToCore, upstreamProxyUrl: provider });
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
    const hero = new Hero({ connectionToCore: createConnection(), upstreamProxyUrl: provider });
    await hero.connect();
    expect(provider.verified).toBe(1);
    await hero.close();
  });

  it('rejects an upstreamProxyUrl it does not understand', () => {
    expect(() => new Hero({ upstreamProxyUrl: { foo: 1 } as any })).toThrow(
      'upstreamProxyUrl must be a url, a proxy pool',
    );
  });
});
