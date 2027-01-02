import { AssignmentType } from '@double-agent/collect-controller/interfaces/IAssignment';
import { readFileSync } from 'fs';
import * as net from 'net';
import * as Path from 'path';
import type PluginBase from '../lib/Plugin';
import Http2Server from '../servers/Http2Server';
import HttpServer from '../servers/HttpServer';
import HttpsServer from '../servers/HttpsServer';
import TlsServer from '../servers/TlsServer';

// What jest.isolateModules did: fn requires modules afresh, and they are forgotten afterwards
function isolateModules(fn: () => void): void {
  const saved = { ...require.cache };
  for (const key of Object.keys(require.cache)) delete require.cache[key];
  try {
    fn();
  } finally {
    for (const key of Object.keys(require.cache)) delete require.cache[key];
    Object.assign(require.cache, saved);
  }
}

const certsDir = Path.resolve(__dirname, '../../../../testing/certs');
const testCerts = {
  key: readFileSync(`${certsDir}/key.pem`),
  cert: readFileSync(`${certsDir}/cert.pem`),
};
// the servers read their certificates from Certs: use the test ones
function useTestCerts(): void {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Certs = require('../servers/Certs');
  Certs.default = () => testCerts;
  Certs.tlsCerts = () => testCerts;
}
useTestCerts();

const context: any = { sessionTracker: {}, plugin: { id: 'test' } };
const blockers: net.Server[] = [];

afterEach(async () => {
  await Promise.all(blockers.splice(0).map(x => new Promise(resolve => x.close(resolve))));
});

test('a server that cannot listen on its port rejects', async () => {
  const [port] = await findFreePorts(1);
  await block(port);
  for (const Server of [HttpServer, HttpsServer, Http2Server, TlsServer]) {
    await expect(withTimeout<unknown>(new Server(port, {}).start(context))).rejects.toMatchObject({
      code: 'EADDRINUSE',
    });
  }
});

test('hands out each plugin port once, also after wrapping around', async () => {
  const [first, last] = await usePluginPorts(4);
  const plugin = createPlugin();
  try {
    for (const sessionId of ['s1', 's2', 's3']) {
      await withTimeout(plugin.createServersForSession(createSession(sessionId)));
    }
    const ports = [
      plugin.httpServer.port,
      ...['s1', 's2', 's3'].map(x => plugin.tlsServerBySessionId[x].port),
    ];
    expect(new Set(ports).size).toBe(4);
    for (const port of ports) {
      expect(port).toBeGreaterThanOrEqual(first);
      expect(port).toBeLessThanOrEqual(last);
    }

    await expect(withTimeout(plugin.createServersForSession(createSession('s4')))).rejects.toThrow(
      'are in use',
    );

    await plugin.closeServersForSession('s2');
    await withTimeout(plugin.createServersForSession(createSession('s5')));
    expect(plugin.tlsServerBySessionId.s5.port).toBe(ports[2]);
  } finally {
    await stopPlugin(plugin);
  }
});

test('skips a plugin port another program listens on', async () => {
  const [first] = await usePluginPorts(4);
  // the first port handed out
  await block(first + 1);
  const plugin = createPlugin();
  try {
    await withTimeout(plugin.createServersForSession(createSession('s1')));
    expect(plugin.httpServer.port).toBe(first + 2);
    expect(plugin.tlsServerBySessionId.s1.port).toBe(first + 3);
  } finally {
    await stopPlugin(plugin);
  }
});

let Plugin: typeof PluginBase;

// Plugin ports from a free range of this many, read by a fresh copy of the Plugin module
async function usePluginPorts(count: number): Promise<[number, number]> {
  // and one past the end, where the counter could go
  const ports = await findFreePorts(count + 1);
  isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Config = require('@double-agent/config').default;
    Config.collect.pluginStartingPort = ports[0];
    Config.collect.pluginMaxPort = ports[count - 1];
    useTestCerts();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    Plugin = require('../lib/Plugin').default;
  });
  return [ports[0], ports[count - 1]];
}

function createPlugin(): any {
  class TestPlugin extends Plugin {
    initialize(): void {
      this.registerRoute('http', '/page', () => null);
      this.registerRoute('tls', '/page', () => null);
      this.registerPages({ route: this.routes.tls['/page'] });
    }
  }
  return new TestPlugin(Path.resolve(__dirname, '../plugins/tcp'));
}

function createSession(id: string): any {
  return { id, assignmentType: AssignmentType.Individual, sessionTracker: {}, pluginDelegate: {} };
}

async function stopPlugin(plugin: any): Promise<void> {
  for (const sessionId of Object.keys(plugin.tlsServerBySessionId)) {
    await plugin.closeServersForSession(sessionId);
  }
  await plugin.httpServer?.stop();
}

async function block(port: number): Promise<void> {
  const server = net.createServer();
  blockers.push(server);
  await new Promise<void>(resolve => server.listen(port, resolve));
}

// consecutive ports nothing listens on
async function findFreePorts(count: number): Promise<number[]> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const first = 40000 + Math.floor(Math.random() * 20000);
    const ports = Array.from({ length: count }, (_, i) => first + i);
    const free = await Promise.all(ports.map(isFree));
    if (free.every(Boolean)) return ports;
  }
  throw new Error('No free ports');
}

function isFree(port: number): Promise<boolean> {
  const server = net.createServer();
  return new Promise(resolve => {
    server.once('error', () => resolve(false));
    server.listen(port, () => server.close(() => resolve(true)));
  });
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timeout: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('No answer within 20 seconds')), 20e3);
    }),
  ]).finally(() => clearTimeout(timeout));
}

test('concurrent activations share a listener and racing cleanup releases it once', async () => {
  await usePluginPorts(3);
  const plugin = createPlugin();
  try {
    await withTimeout(
      Promise.all(['a', 'b'].map(id => plugin.createServersForSession(createSession(id)))),
    );
    const stop = vi.spyOn(plugin.tlsServerBySessionId.a, 'stop');
    await Promise.all([plugin.closeServersForSession('a'), plugin.closeServersForSession('a')]);
    expect(stop).toHaveBeenCalledTimes(1);
    await withTimeout(plugin.createServersForSession(createSession('c')));
    expect(plugin.tlsServerBySessionId.c).toBeDefined();
  } finally {
    await stopPlugin(plugin);
  }
});
test('a briefly occupied port becomes available again after wraparound', async () => {
  const [first] = await usePluginPorts(3);
  await block(first + 1);
  const plugin = createPlugin();
  try {
    await withTimeout(plugin.createServersForSession(createSession('a')));
    const blocker = blockers.pop()!;
    await new Promise<void>(resolve => blocker.close(() => resolve()));
    await withTimeout(plugin.createServersForSession(createSession('b')));
    expect(plugin.tlsServerBySessionId.b.port).toBe(first + 1);
  } finally {
    await stopPlugin(plugin);
  }
});
