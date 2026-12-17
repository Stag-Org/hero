"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const RequestSession_1 = require("@stag-org/unblocked-agent-mitm/handlers/RequestSession");
const proxy_1 = require("proxy");
const MitmProxy_1 = require("@stag-org/unblocked-agent-mitm/lib/MitmProxy");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const http = require("http");
const utils_1 = require("@stag-org/commons/lib/utils");
const lookupPublicIp_1 = require("../lib/helpers/lookupPublicIp");
const index_1 = require("../index");
let koaServer;
let pool;
beforeEach(unblocked_agent_testing_1.Helpers.beforeEach);
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    await pool.start();
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    koaServer = await unblocked_agent_testing_1.Helpers.runKoaServer();
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(unblocked_agent_testing_1.Helpers.afterEach);
// The public IP these tests use when they don't run against the real lookup services (#119): an address from
// TEST-NET-3 (RFC 5737), which no real host has.
const testPublicIp = '203.0.113.7';
test('can read the ip from a lookup service through a mitm socket', async () => {
    const lookupService = await unblocked_agent_testing_1.Helpers.runHttpsServer((req, res) => res.end(testPublicIp));
    const mitmServer = await MitmProxy_1.default.start(null);
    unblocked_agent_testing_1.Helpers.needsClosing.push(mitmServer);
    const session = new RequestSession_1.default(`local`, {}, unblocked_agent_testing_1.TestLogger.forTest(module));
    mitmServer.registerSession(session, false);
    unblocked_agent_testing_1.Helpers.needsClosing.push(session);
    await expect((0, lookupPublicIp_1.default)(lookupService.baseUrl, session.requestAgent)).resolves.toBe(testPublicIp);
});
// interop checks against the real lookup services
(0, unblocked_agent_testing_1.networkTest)('can resolve a v4 address', async () => {
    await expect(ipLookupWithRetries()).resolves.toBeTruthy();
});
(0, unblocked_agent_testing_1.networkTest)('can resolve an ip address with a mitm socket', async () => {
    const mitmServer = await MitmProxy_1.default.start(null);
    unblocked_agent_testing_1.Helpers.needsClosing.push(mitmServer);
    const session = new RequestSession_1.default(`1`, {}, unblocked_agent_testing_1.TestLogger.forTest(module));
    mitmServer.registerSession(session, false);
    unblocked_agent_testing_1.Helpers.needsClosing.push(session);
    await expect(ipLookupWithRetries(session.requestAgent)).resolves.toBeTruthy();
});
test('should override webrtc ip', async () => {
    // the real public IP, and a public STUN server to find it, only in a network test run (#119)
    const publicIp = unblocked_agent_testing_1.isNetworkTestRun ? await ipLookupWithRetries() : testPublicIp;
    const proxy = await startProxy();
    const proxyPort = proxy.address().port;
    const agent = await pool.createAgent({
        options: {
            upstreamProxyUrl: `http://localhost:${proxyPort}`,
            upstreamProxyIpMask: {
                publicIp,
                proxyIp: '1.1.1.1',
            },
        },
    });
    const browserPlugin = agent.plugins.instances[0];
    // @ts-expect-error
    const domSpy = jest.spyOn(browserPlugin.domOverridesBuilder, 'add');
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    expect(domSpy).toHaveBeenCalledWith('webrtc', {
        localIp: expect.any(String),
        proxyIp: '1.1.1.1',
    });
    const resultCandidates = await page.evaluate(webrtcScript(unblocked_agent_testing_1.isNetworkTestRun));
    if (resultCandidates.length) {
        expect(resultCandidates.filter(x => x.includes('1.1.1.1')).length).toBeGreaterThanOrEqual(0);
        expect(resultCandidates.find(x => x.includes(publicIp))).toBeFalsy();
    }
});
test('should override webrtc ip when mitm disabled', async () => {
    // the real public IP, and a public STUN server to find it, only in a network test run (#119)
    const publicIp = unblocked_agent_testing_1.isNetworkTestRun ? await ipLookupWithRetries() : testPublicIp;
    const proxy = await startProxy();
    const proxyPort = proxy.address().port;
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
    const browserPlugin = agent.plugins.instances[0];
    // @ts-expect-error
    const domSpy = jest.spyOn(browserPlugin.domOverridesBuilder, 'add');
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    expect(domSpy).toHaveBeenCalledWith('webrtc', {
        localIp: expect.any(String),
        proxyIp: '1.1.1.1',
    });
    const resultCandidates = await page.evaluate(webrtcScript(unblocked_agent_testing_1.isNetworkTestRun));
    expect(resultCandidates.length).toBeGreaterThanOrEqual(1);
    expect(resultCandidates.find(x => x.includes(publicIp))).toBeFalsy();
});
async function ipLookupWithRetries(agent) {
    for (const service of Object.values(lookupPublicIp_1.IpLookupServices)) {
        try {
            return await (0, lookupPublicIp_1.default)(service, agent);
        }
        catch { }
    }
    throw new Error('Ip lookup failed');
}
async function startProxy() {
    const proxyPromise = (0, utils_1.createPromise)();
    const server = http.createServer();
    const proxy = (0, proxy_1.createProxy)(server);
    proxy.listen(0, () => {
        proxyPromise.resolve();
    });
    proxy.unref();
    unblocked_agent_testing_1.Helpers.needsClosing.push({
        close() {
            server.close();
        },
    });
    await proxyPromise.promise;
    return proxy;
}
// Without a STUN server, Chrome gathers only host candidates (its own interfaces).
const webrtcScript = (useStunServer) => `(() => {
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
//# sourceMappingURL=publicIp.test.js.map