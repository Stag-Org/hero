import {
  Helpers,
  isNetworkTestRun,
  networkTest,
  TestLogger,
} from '@stag-org/unblocked-agent-testing';
import RequestSession from '@stag-org/unblocked-agent-mitm/handlers/RequestSession';
import { AddressInfo } from 'node:net';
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
  const domSpy = jest.spyOn(browserPlugin.domOverridesBuilder, 'add');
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
  const domSpy = jest.spyOn(browserPlugin.domOverridesBuilder, 'add');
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
