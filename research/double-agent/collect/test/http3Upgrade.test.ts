import * as Path from 'path';
import * as vm from 'vm';
import Config from '@double-agent/config';
import Http3UpgradePlugin from '../plugins/http3-upgrade';
import UdpProbeServer from '../lib/UdpProbeServer';

const pluginDir = Path.resolve(__dirname, '../plugins/http3-upgrade');
const originalStunPort = Config.collect.stunPort;
// when each address last tried HTTP/3
let attempts: Map<string, number>;
let now: number;

beforeEach(() => {
  Config.collect.stunPort = 3478;
  attempts = new Map();
  now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});

afterEach(() => {
  Config.collect.stunPort = originalStunPort;
  vi.restoreAllMocks();
});

test('requests its resources with the session in the URL', async () => {
  const session = openSession(createPlugin(), '7', '203.0.113.5');
  await session.load();
  const urls: string[] = [];
  const window: any = {
    pageQueue: [],
    console,
    URL,
    setTimeout: (fn: () => void) => setImmediate(fn),
    fetch: async (url: string) => urls.push(url),
  };
  window.window = window;
  const script = session.html.match(/\(function http3Probe[\s\S]*?(?=<\/script>)/)[0];
  vm.runInNewContext(script, window);
  await Promise.all(window.pageQueue);

  const resources = urls.filter(x => x.includes('/resource')).map(x => new URL(x));
  expect(resources.map(x => x.searchParams.get('sessionId'))).toEqual(['7', '7', '7', '7']);
  expect(new Set(resources.map(x => x.href)).size).toBe(4);
});

test('saves whether the browser tried HTTP/3', async () => {
  const plugin = createPlugin();
  const tries = openSession(plugin, '1', '203.0.113.5');
  const doesNot = openSession(plugin, '2', '203.0.113.6');
  await tries.load();
  await doesNot.load();
  attempts.set('203.0.113.5', now + 500);
  await tries.save();
  await doesNot.save();
  expect(tries.saved).toEqual({ https: { attempted: true, quicVersion: '00000001' } });
  expect(doesNot.saved).toEqual({ https: { attempted: false } });
});

test("does not save an attempt that can be another session's from the same address", async () => {
  const plugin = createPlugin();
  const first = openSession(plugin, '1', '203.0.113.5');
  const second = openSession(plugin, '2', '203.0.113.5');
  await first.load();
  now += 100;
  await second.load();
  attempts.set('203.0.113.5', now + 500);
  now += 2000;
  await first.save();
  await second.save();
  expect([first.saved, second.saved]).toEqual([undefined, undefined]);

  // one at a time, each attempt is the session's own
  const third = openSession(plugin, '3', '203.0.113.5');
  await third.load();
  attempts.set('203.0.113.5', now + 500);
  await third.save();
  expect(third.saved.https.attempted).toBe(true);
});

test('saves sessions of one address when none tried, and after a page that was left', async () => {
  const plugin = createPlugin();
  const left = openSession(plugin, '1', '203.0.113.5');
  const first = openSession(plugin, '2', '203.0.113.5');
  await left.load();
  await first.load();
  await first.save();
  expect(first.saved).toEqual({ https: { attempted: false } });

  now += 120e3;
  const second = openSession(plugin, '3', '203.0.113.5');
  await second.load();
  attempts.set('203.0.113.5', now + 500);
  await second.save();
  expect(second.saved.https.attempted).toBe(true);
});

test('saves nothing when the UDP server could not listen', async () => {
  const session = openSession(createPlugin(false), '1', '203.0.113.5');
  await session.load();
  await session.save();
  expect(session.isAnswered).toBe(true);
  expect(session.saved).toBeUndefined();
});

function createPlugin(isListening = true): any {
  const server = {
    quicAttemptFrom: (address: string, since: number) =>
      attempts.get(address) >= since ? '00000001' : undefined,
  };
  vi.spyOn(UdpProbeServer, 'shared').mockResolvedValue(isListening ? (server as any) : null);
  return new Http3UpgradePlugin(pluginDir);
}

function openSession(plugin: any, id: string, address: string) {
  const result = { html: '', saved: undefined as any, isAnswered: false, load, save };
  const ctx = {
    session: {
      id,
      getPluginProfileData: (_plugin: any, data: any) => data,
      savePluginProfileData: (_plugin: any, data: any) => (result.saved = data),
    },
    requestDetails: { remoteAddress: `::ffff:${address}:50000` },
    buildUrl: (path: string) => `https://example.test/http3-upgrade${path}?sessionId=${id}`,
  };
  async function load(): Promise<void> {
    const res = { setHeader() {}, end: (html: string) => (result.html = html) };
    await plugin.routes.https['/'].handlerFn({ ...ctx, res });
  }
  async function save(): Promise<void> {
    const res = { setHeader() {}, end: () => (result.isAnswered = true) };
    await plugin.routes.https['/save'].handlerFn({ ...ctx, res });
  }
  return result;
}
