"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Helpers = require("@stag-org/unblocked-agent-testing/helpers");
const browserUtils_1 = require("@stag-org/unblocked-agent-testing/browserUtils");
const unblocked_agent_1 = require("@stag-org/unblocked-agent");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const DomOverridesBuilder_1 = require("../lib/DomOverridesBuilder");
const IBrowserEmulatorConfig_1 = require("../interfaces/IBrowserEmulatorConfig");
let browser;
let httpServer;
let context;
beforeEach(Helpers.beforeEach);
beforeAll(async () => {
    browser = new unblocked_agent_1.Browser(browserUtils_1.defaultBrowserEngine, browserUtils_1.defaultHooks);
    Helpers.onClose(() => browser.close(), true);
    await browser.launch();
    context = await browser.newContext({ logger: unblocked_agent_testing_1.TestLogger.forTest(module) });
    Helpers.onClose(() => context.close().catch(), true);
    httpServer = await Helpers.runKoaServer(true);
    httpServer.get('/masks', ctx => {
        ctx.body = '<html><body></body></html>';
    });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);
async function evaluate(builder, script) {
    const page = await context.newPage();
    Helpers.onClose(() => page.close());
    await page.addNewDocumentScript(builder.build('page').script, false);
    await page.navigate(`${httpServer.baseUrl}/masks`);
    await page.mainFrame.waitForLoad();
    return await page.evaluate(script);
}
test('WebGL getParameter reads its argument as Chrome does (#172)', async () => {
    const builder = new DomOverridesBuilder_1.default();
    builder.add(IBrowserEmulatorConfig_1.InjectedScript.WEBGL_RENDERING_CONTEXT_PROTOTYPE_GETPARAMETERS, {
        parameters: { 37445: 'Emulated Inc.', 37446: 'Emulated GPU' },
    });
    const answers = await evaluate(builder, `(() => {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return 'no webgl';
  gl.getExtension('WEBGL_debug_renderer_info');
  let valueOfCalls = 0;
  const counted = { valueOf: () => { valueOfCalls += 1; return 37446; } };
  const error = fn => { try { fn(); return 'no error'; } catch (err) { return err.constructor.name; } };
  return {
    number: gl.getParameter(37446),
    fraction: gl.getParameter(37446.5),
    string: gl.getParameter('37446'),
    numberObject: gl.getParameter(new Number(37446)),
    wrapped: gl.getParameter(37446 + 2 ** 32),
    valueOf: gl.getParameter(counted),
    valueOfCalls,
    vendor: gl.getParameter(37445.9),
    noArgument: error(() => gl.getParameter()),
    symbol: error(() => gl.getParameter(Symbol('x'))),
  };
})()`);
    expect(answers).toEqual({
        number: 'Emulated GPU',
        fraction: 'Emulated GPU',
        string: 'Emulated GPU',
        numberObject: 'Emulated GPU',
        wrapped: 'Emulated GPU',
        valueOf: 'Emulated GPU',
        valueOfCalls: 1,
        vendor: 'Emulated Inc.',
        noArgument: 'TypeError',
        symbol: 'TypeError',
    });
});
test('WebRTC hides the real IP everywhere it appears (#173)', async () => {
    const builder = new DomOverridesBuilder_1.default();
    builder.add(IBrowserEmulatorConfig_1.InjectedScript.WEBRTC, { localIp: '10.9.8.7', proxyIp: '1.1.1.1' });
    const answers = await evaluate(builder, `(() => {
  const line = port => 'a=candidate:1 1 udp 2122260223 10.9.8.7 ' + port + ' typ host';
  const sdp = ['v=0', 'o=- 1 2 IN IP4 10.9.8.7', line(5000), line(5001), line(5002), ''].join('\\r\\n');
  const description = new RTCSessionDescription({ type: 'offer', sdp });
  const candidate = new RTCIceCandidate({
    candidate: 'candidate:1 1 udp 2122260223 10.9.8.7 5000 typ host',
    sdpMid: '0',
  });
  const endOfCandidates = new RTCIceCandidate({ candidate: '', sdpMid: '0' });
  return {
    sdp: description.sdp,
    json: JSON.stringify(description),
    candidate: candidate.candidate,
    address: candidate.address,
    candidateJson: JSON.stringify(candidate),
    emptyAddress: endOfCandidates.address,
    emptyJson: JSON.stringify(endOfCandidates),
  };
})()`);
    expect(JSON.stringify(answers)).not.toContain('10.9.8.7');
    expect(answers.sdp.match(/1\.1\.1\.1/g)).toHaveLength(4);
    expect(JSON.parse(answers.json).sdp).toBe(answers.sdp);
    expect(answers.address).toBe('1.1.1.1');
    expect(answers.candidate).toContain(' 1.1.1.1 5000 ');
    expect(JSON.parse(answers.candidateJson).candidate).toBe(answers.candidate);
    expect(answers.emptyAddress).toBeNull();
    expect(JSON.parse(answers.emptyJson).candidate).toBe('');
});
//# sourceMappingURL=webGlAndWebRtcMasks.test.js.map