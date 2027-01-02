import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import ITcpSettings from '@stag-org/unblocked-specification/agent/net/ITcpSettings';
import Pool from '../lib/Pool';

test('an already closed agent cannot reserve a slot using either entry point', async () => {
  const pool = new Pool({ maxConcurrentAgents: 1 });
  const agent = pool.createAgent();
  try {
    await agent.close();
    await expect(agent.newPage()).rejects.toThrow('Agent closed');
    await expect(agent.openHttpOnly()).rejects.toThrow('Agent closed');
    expect(pool.activeAgentsCount).toBe(0);
  } finally {
    await pool.close();
  }
});

test('failed initialization releases a reservation and a replacement can start', async () => {
  const pool = new Pool({ maxConcurrentAgents: 1 });
  const agent = pool.createAgent();
  const failure = new Error('fixture initialization failed');
  const hook = vi.fn(async () => {
    throw failure;
  });
  agent.hook({ onHttpAgentInitialized: hook });
  try {
    const results = await Promise.allSettled([agent.openHttpOnly(), agent.openHttpOnly()]);
    expect(results).toEqual([
      { status: 'rejected', reason: failure },
      { status: 'rejected', reason: failure },
    ]);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(pool.activeAgentsCount).toBe(0);
    expect(pool.agentsById.has(agent.id)).toBe(false);
    const next = pool.createAgent();
    await next.openHttpOnly();
    expect(pool.activeAgentsCount).toBe(1);
    await next.close();
    expect(pool.activeAgentsCount).toBe(0);
  } finally {
    await pool.close();
  }
});

test('asynchronous configuration can provide the engine before allocation', async () => {
  const pool = new Pool({ maxConcurrentAgents: 1 });
  const agent = pool.createAgent();
  const engine = BrowserUtils.defaultBrowserEngine;
  const stop = new Error('reached allocation');
  const get = vi.spyOn(pool, 'getBrowser').mockRejectedValue(stop);
  agent.hook({
    async configure(profile: typeof agent.emulationProfile) {
      profile.browserEngine = undefined;
      await new Promise<void>(resolve => setImmediate(resolve));
      profile.browserEngine = engine;
    },
  } as any);
  try {
    await expect(agent.open()).rejects.toBe(stop);
    expect(get.mock.calls[0][0]).toBe(engine);
    expect(pool.activeAgentsCount).toBe(0);
  } finally {
    await pool.close();
  }
});

test('closing while configuring prevents a late initialization hook', async () => {
  const pool = new Pool({ maxConcurrentAgents: 1 });
  const agent = pool.createAgent();
  let finish!: () => void;
  const configuring = new Promise<void>(resolve => {
    finish = resolve;
  });
  const hook = vi.fn(async () => {});
  const hooks = { configure: () => configuring, onHttpAgentInitialized: hook };
  agent.hook(hooks);
  try {
    const opened = agent.openHttpOnly();
    await agent.close();
    finish();
    await expect(opened).rejects.toThrow('Agent closed');
    expect(hook).not.toHaveBeenCalled();
    expect(pool.activeAgentsCount).toBe(0);
  } finally {
    await pool.close();
  }
});

test('HTTP initialization observes routing policy from asynchronous hooks', async () => {
  const pool = new Pool({ maxConcurrentAgents: 1 });
  const agent = pool.createAgent();
  const seen = vi.fn();
  const plugin = {
    async configure(profile: typeof agent.emulationProfile) {
      await new Promise(setImmediate);
      profile.upstreamProxyUrl = 'http://gateway.invalid:8080';
      profile.upstreamProxyUseLocalDns = true;
    },
    async onHttpAgentInitialized() {
      seen(
        agent.mitmRequestSession.upstreamProxyUrl,
        agent.mitmRequestSession.upstreamProxyUseSystemDns,
      );
    },
  };
  agent.hook(plugin);
  try {
    await agent.openHttpOnly();
    expect(seen).toHaveBeenCalledWith('http://gateway.invalid:8080', true);
  } finally {
    await agent.close();
    await pool.close();
  }
});

test('network settings observe hooks added after the agent is created', async () => {
  const calls: string[] = [];
  class Emulator {
    static id = 'emulator';
    onTcpConfiguration(settings: ITcpSettings) {
      calls.push('emulator');
      settings.tcpTtl = 64;
      settings.tcpWindowSize = 1000;
    }
  }
  const pool = new Pool({ maxConcurrentAgents: 1, plugins: [Emulator] });
  const agent = pool.createAgent();
  const dnsOverTlsConnection = { host: '127.0.0.1', servername: 'dns.invalid', port: 853 };
  agent.hook({
    onDnsConfiguration(settings) {
      calls.push('dns');
      settings.dnsOverTlsConnection = dnsOverTlsConnection;
    },
    onTcpConfiguration(settings) {
      calls.push('tcp');
      settings.tcpTtl = 128;
    },
    onTlsConfiguration(settings) {
      calls.push('tls');
      settings.tlsClientHelloId = 'chrome-158';
    },
  });
  try {
    await agent.openHttpOnly();
    expect(calls).toEqual(['emulator', 'tcp', 'tls', 'dns']);
    const { requestAgent, dns } = agent.mitmRequestSession as any;
    expect(requestAgent.socketSession.options).toMatchObject({
      tcpTtl: 128,
      tcpWindowSize: 1000,
      clientHelloId: 'chrome-158',
    });
    expect(dns.dnsSettings).toEqual({ dnsOverTlsConnection });
  } finally {
    await agent.close();
    await pool.close();
  }
});

test('an agent closed before it opens leaves no network process', async () => {
  const pool = new Pool({ maxConcurrentAgents: 1 });
  const agent = pool.createAgent();
  await agent.close();
  expect(agent.mitmRequestSession.isClosing).toBe(true);
  await pool.close();
});
