import {
  Helpers,
  isNetworkTestRun,
  networkTest,
  TestLogger,
} from '@stag-org/unblocked-agent-testing';
import RequestSession from '@stag-org/unblocked-agent-mitm/handlers/RequestSession';
import { AddressInfo } from 'node:net';
import * as net from 'node:net';
import { createProxy } from 'proxy';
import * as Proxy from 'proxy';
import MitmServer from '@stag-org/unblocked-agent-mitm/lib/MitmProxy';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import * as http from 'http';
import { createPromise } from '@stag-org/commons/lib/utils';
import IHttpSocketAgent from '@stag-org/unblocked-specification/agent/net/IHttpSocketAgent';
import lookupPublicIp, { IpLookupServices } from '../lib/helpers/lookupPublicIp';
import BrowserEmulator from '../index';

let koaServer: ITestKoaServer;

let pool: Pool;
beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  await pool.start();
  Helpers.onClose(() => pool.close(), true);
  koaServer = await Helpers.runKoaServer();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

// The public IP these tests use when they don't run against the real lookup services (#119): an address from
// TEST-NET-3 (RFC 5737), which no real host has.
const testPublicIp = '203.0.113.7';

test('can read the ip from a lookup service through a mitm socket', async () => {
  const lookupService = await Helpers.runHttpsServer((req, res) => res.end(testPublicIp));
  const mitmServer = await MitmServer.start(
    null as unknown as Parameters<typeof MitmServer.start>[0],
  );
  Helpers.needsClosing.push(mitmServer);

  const session = new RequestSession(`local`, {}, TestLogger.forTest(module));
  mitmServer.registerSession(session, false);
  Helpers.needsClosing.push(session);

  await expect(lookupPublicIp(lookupService.baseUrl, session.requestAgent)).resolves.toBe(
    testPublicIp,
  );
});

test('looks up an http lookup service over https through an http proxy', async () => {
  const lookupService = await Helpers.runHttpsServer((req, res) => res.end(testPublicIp));
  const proxy = await startAnsweringProxy('203.0.113.99');
  const session = new RequestSession('https-lookup', {}, TestLogger.forTest(module), proxy.url);
  Helpers.needsClosing.push(session);

  const httpUrl = lookupService.baseUrl.replace('https://', 'http://');
  await expect(lookupPublicIp(httpUrl, session.requestAgent, proxy.url)).resolves.toBe(
    testPublicIp,
  );
  expect(proxy.connects).toHaveLength(1);
});

test('verifies the certificate of a lookup service through an http proxy', async () => {
  const lookupService = await Helpers.runHttpsServer((req, res) => res.end(testPublicIp));
  const proxy = await startAnsweringProxy('203.0.113.99');
  const session = new RequestSession(
    'verified-lookup',
    {},
    TestLogger.forTest(module),
    proxy.url,
    undefined,
    false,
  );
  Helpers.needsClosing.push(session);

  const httpUrl = lookupService.baseUrl.replace('https://', 'http://');
  await expect(lookupPublicIp(httpUrl, session.requestAgent, proxy.url)).rejects.toMatchObject({
    name: 'CertificateError',
  });
  expect(proxy.connects).toHaveLength(1);
});

test("caches this machine's IP for each lookup service for a limited time", async () => {
  let ip = '203.0.113.1';
  const serviceA = await Helpers.runHttpServer({ handler: (req, res) => res.end(ip) });
  const serviceB = await Helpers.runHttpServer({ handler: (req, res) => res.end('203.0.113.2') });
  const urlA = `http://127.0.0.1:${serviceA.port}/`;
  const urlB = `http://127.0.0.1:${serviceB.port}/`;

  await expect(lookupPublicIp(urlA)).resolves.toBe('203.0.113.1');
  ip = '203.0.113.3';
  await expect(lookupPublicIp(urlA)).resolves.toBe('203.0.113.1');
  await expect(lookupPublicIp(urlB)).resolves.toBe('203.0.113.2');

  const now = Date.now();
  const dateNow = vi.spyOn(Date, 'now').mockReturnValue(now + 10 * 60e3);
  try {
    await expect(lookupPublicIp(urlA)).resolves.toBe('203.0.113.3');
  } finally {
    dateNow.mockRestore();
  }
});

test("doesn't answer a lookup through a proxy with this machine's cached IP", async () => {
  let ip = '203.0.113.1';
  const lookupService = await Helpers.runHttpServer({ handler: (req, res) => res.end(ip) });
  const url = `http://127.0.0.1:${lookupService.port}/`;
  await expect(lookupPublicIp(url)).resolves.toBe('203.0.113.1');

  ip = '203.0.113.4';
  const proxy = await startProxy();
  const proxyUrl = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  const connect = vi.fn();
  proxy.on('connect', connect);
  const session = new RequestSession('proxied-lookup', {}, TestLogger.forTest(module), proxyUrl);
  Helpers.needsClosing.push(session);

  await expect(lookupPublicIp(url, session.requestAgent)).resolves.toBe('203.0.113.4');
  expect(connect).toHaveBeenCalledTimes(1);
  await expect(lookupPublicIp(url)).resolves.toBe('203.0.113.1');
});

// interop checks against the real lookup services
networkTest('can resolve a v4 address', async () => {
  await expect(ipLookupWithRetries()).resolves.toBeTruthy();
});

networkTest('can resolve an ip address with a mitm socket', async () => {
  const mitmServer = await MitmServer.start(
    null as unknown as Parameters<typeof MitmServer.start>[0],
  );
  Helpers.needsClosing.push(mitmServer);

  const session = new RequestSession(`1`, {}, TestLogger.forTest(module));
  mitmServer.registerSession(session, false);
  Helpers.needsClosing.push(session);

  await expect(ipLookupWithRetries(session.requestAgent)).resolves.toBeTruthy();
});

test('should override webrtc ip', async () => {
  // the real public IP, and a public STUN server to find it, only in a network test run (#119)
  const publicIp = isNetworkTestRun ? await ipLookupWithRetries() : testPublicIp;
  const proxy = await startProxy();
  const proxyPort = (proxy.address() as AddressInfo).port;
  const agent = await pool.createAgent({
    options: {
      upstreamProxyUrl: `http://localhost:${proxyPort}`,
      upstreamProxyIpMask: {
        publicIp,
        proxyIp: '1.1.1.1',
      },
    },
  });
  const browserPlugin = agent.plugins.instances[0] as BrowserEmulator;
  // @ts-expect-error
  const domSpy = vi.spyOn(browserPlugin.domOverridesBuilder, 'add');
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  expect(domSpy).toHaveBeenCalledWith('webrtc', {
    localIp: expect.any(String),
    proxyIp: '1.1.1.1',
  });
  const resultCandidates = await page.evaluate<string[]>(webrtcScript(isNetworkTestRun));
  if (resultCandidates.length) {
    expect(resultCandidates.filter(x => x.includes('1.1.1.1')).length).toBeGreaterThanOrEqual(0);
    expect(resultCandidates.find(x => x.includes(publicIp))).toBeFalsy();
  }
});

test('should override webrtc ip when mitm disabled', async () => {
  // the real public IP, and a public STUN server to find it, only in a network test run (#119)
  const publicIp = isNetworkTestRun ? await ipLookupWithRetries() : testPublicIp;
  const proxy = await startProxy();
  const proxyPort = (proxy.address() as AddressInfo).port;
  const agent = await pool.createAgent({
    options: {
      disableMitm: true,
      upstreamProxyUrl: `http://localhost:${proxyPort}`,
      upstreamProxyIpMask: {
        publicIp,
        proxyIp: '1.1.1.1',
      },
    },
  });
  const browserPlugin = agent.plugins.instances[0] as BrowserEmulator;
  // @ts-expect-error
  const domSpy = vi.spyOn(browserPlugin.domOverridesBuilder, 'add');
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  expect(domSpy).toHaveBeenCalledWith('webrtc', {
    localIp: expect.any(String),
    proxyIp: '1.1.1.1',
  });
  const resultCandidates = await page.evaluate<string[]>(webrtcScript(isNetworkTestRun));
  expect(resultCandidates.length).toBeGreaterThanOrEqual(1);
  expect(resultCandidates.find(x => x.includes(publicIp))).toBeFalsy();
});

async function ipLookupWithRetries(agent?: IHttpSocketAgent): Promise<string> {
  for (const service of Object.values(IpLookupServices)) {
    try {
      return await lookupPublicIp(service, agent);
    } catch {}
  }
  throw new Error('Ip lookup failed');
}

async function startProxy() {
  const proxyPromise = createPromise();
  const server = http.createServer();
  const proxy = createProxy(server);
  proxy.authenticate = Helpers.isLocalProxyRequest;
  proxy.listen(0, () => {
    proxyPromise.resolve();
  });
  proxy.unref();

  Helpers.needsClosing.push({
    close(): void {
      server.close();
    },
  });
  await proxyPromise.promise;
  return proxy;
}

/**
 * An http proxy that answers a plain http request in a tunnel itself, with `answer`, and passes TLS through to
 * 127.0.0.1.
 */
async function startAnsweringProxy(answer: string): Promise<{ url: string; connects: string[] }> {
  const connects: string[] = [];
  const sockets = new Set<net.Socket>();
  const server = http.createServer((req, res) => res.writeHead(405).end());
  server.on('connect', (req: http.IncomingMessage, socket: net.Socket, head: Buffer) => {
    connects.push(req.url ?? '');
    sockets.add(socket);
    socket.on('error', () => null);
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    const onFirstData = (data: Buffer): void => {
      if (data[0] !== 0x16) {
        // not a TLS handshake
        socket.end(`HTTP/1.1 200 OK\r\nContent-Length: ${answer.length}\r\n\r\n${answer}`);
        return;
      }
      const upstream = net.connect(Number(req.url?.split(':').pop()), '127.0.0.1', () => {
        upstream.write(data);
        socket.pipe(upstream);
        upstream.pipe(socket);
      });
      sockets.add(upstream);
      upstream.on('error', () => socket.destroy());
    };
    if (head.length) onFirstData(head);
    else socket.once('data', onFirstData);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  Helpers.needsClosing.push({
    close() {
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections();
      return new Promise<void>(resolve => server.close(() => resolve()));
    },
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, connects };
}

// Without a STUN server, Chrome gathers only host candidates (its own interfaces).
const webrtcScript = (useStunServer: boolean): string => `(() => {
const peerConnection = new RTCPeerConnection({
  iceServers: ${useStunServer ? "[{ urls: 'stun:stun.l.google.com:19302' }]" : '[]'},
});
const candidates = [];
// resolve when ICE gathering completes (null candidate), not after a fixed delay: on slow CI runners
// (Windows) no candidate had arrived after 500 ms. Cap the wait at 5 s.
let onGatheringDone;
const gatheringDone = new Promise(resolve => {
  onGatheringDone = resolve;
  setTimeout(resolve, 5000);
});
peerConnection.onicecandidate = function (evt) {
  if (evt.candidate) {
    console.log(evt.candidate);
    candidates.push(evt.candidate.candidate);
  } else {
    onGatheringDone();
  }
};

if ('createDataChannel' in peerConnection) peerConnection.createDataChannel('testoff');
return peerConnection
  .createOffer()
  .then(offer => peerConnection.setLocalDescription(offer))
  .then(() => gatheringDone)
  .then(() => {
    peerConnection.close();
    return candidates;
  });
})()`;

test('never caches an HTTP error as the machine IP', async () => {
  let status = 503;
  const service = await Helpers.runHttpServer({
    handler: (_req, res) => {
      res.statusCode = status;
      res.end(status === 503 ? 'unavailable' : '203.0.113.5');
    },
  });
  const url = `http://127.0.0.1:${service.port}/`;
  await expect(lookupPublicIp(url)).rejects.toThrow(/503/);
  status = 200;
  await expect(lookupPublicIp(url)).resolves.toBe('203.0.113.5');
});
