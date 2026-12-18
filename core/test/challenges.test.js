"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_testing_1 = require("@stag-org/hero-testing");
const index_1 = require("../index");
const challengeSignals_1 = require("../lib/challenges/challengeSignals");
const CloudflareChallengeDetector_1 = require("../lib/challenges/CloudflareChallengeDetector");
let connection;
const defaultDetectors = index_1.default.challengeDetectors;
const widgetPattern = /^https:\/\/localhost:\d+\/widget/;
beforeAll(() => {
    const core = new index_1.default();
    connection = core.addConnection();
    hero_testing_1.Helpers.onClose(() => connection.disconnect(), true);
    // the widget fixture is served from its own server, so it is a cross-origin frame
    challengeSignals_1.default.cloudflare.widgetFrameUrls.push(widgetPattern);
});
afterAll(async () => {
    challengeSignals_1.default.cloudflare.widgetFrameUrls.splice(challengeSignals_1.default.cloudflare.widgetFrameUrls.indexOf(widgetPattern), 1);
    await hero_testing_1.Helpers.afterAll();
});
afterEach(async () => {
    index_1.default.challengeDetectors = defaultDetectors;
    index_1.default.onChallenge = undefined;
    await hero_testing_1.Helpers.afterEach();
});
async function createTab() {
    const meta = await connection.createSession();
    const session = index_1.Session.get(meta.sessionId);
    hero_testing_1.Helpers.needsClosing.push(session);
    return { session: session, tab: index_1.Session.getTab(meta) };
}
const interstitialHtml = `<html><head><title>Just a moment...</title>
<script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script></head>
<body>Checking your browser</body></html>`;
async function runInterstitialServer(clearsAfterMs) {
    return await hero_testing_1.Helpers.runHttpsServer((req, res) => {
        if (req.url.startsWith('/cdn-cgi/challenge-platform/')) {
            res.setHeader('content-type', 'application/javascript');
            if (clearsAfterMs === null)
                return res.end('');
            return res.end(`setTimeout(() => { document.cookie = 'cf_clearance=ok; path=/'; location.reload(); }, ${clearsAfterMs});`);
        }
        if (req.url === '/protected') {
            if ((req.headers.cookie ?? '').includes('cf_clearance=ok')) {
                res.setHeader('content-type', 'text/html');
                return res.end('<html><head><title>Real page</title></head><body>welcome</body></html>');
            }
            res.statusCode = 503;
            res.setHeader('cf-mitigated', 'challenge');
            res.setHeader('content-type', 'text/html');
            return res.end(interstitialHtml);
        }
        res.end('');
    });
}
describe('interstitial', () => {
    test('goto with handleChallenges waits out the interstitial and resolves on the real page', async () => {
        const server = await runInterstitialServer(800);
        const { tab, session } = await createTab();
        const resource = await tab.goto(`${server.baseUrl}/protected`, { handleChallenges: true });
        expect(resource.response.statusCode).toBe(200);
        await tab.waitForLoad('DomContentLoaded');
        expect(await tab.mainFrameEnvironment.frame.evaluate('document.title')).toBe('Real page');
        const results = await tab.getChallenges();
        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({
            vendor: 'cloudflare',
            kind: 'interstitial',
            outcome: 'passed',
            didClick: false,
            handledBy: 'hero',
        });
        expect(results[0].durationMs).toBeGreaterThan(500);
        session.db.flush();
        const records = session.db.challenges.all();
        expect(records.map(x => x.event)).toEqual(['detected', 'resolved']);
        expect(records[1].outcome).toBe('passed');
        const summary = session.getSummary().challenges;
        expect(summary).toMatchObject({ total: 1, passed: 1, failed: 0, timeout: 0 });
        expect(summary.userAgentString).toContain('Chrome/');
    });
    test('an interstitial that does not clear reports a timeout, without retrying', async () => {
        const server = await runInterstitialServer(null);
        const { tab } = await createTab();
        const detected = [];
        tab.on('challenge', x => detected.push(x));
        await tab.goto(`${server.baseUrl}/protected`);
        const result = await tab.waitForChallenge({ timeoutMs: 2e3 });
        expect(result).toMatchObject({ outcome: 'timeout', kind: 'interstitial', didClick: false });
        expect(detected).toHaveLength(1);
    });
    test('a page without a challenge resolves with null', async () => {
        const server = await hero_testing_1.Helpers.runHttpsServer((req, res) => res.end('<html>plain</html>'));
        const { tab } = await createTab();
        await tab.goto(server.url, { handleChallenges: true });
        expect(await tab.waitForChallenge({ timeoutMs: 1e3 })).toBe(null);
        expect(await tab.getChallenges()).toHaveLength(0);
    });
});
describe('widget', () => {
    async function runWidgetServers(solves) {
        const state = { clicks: 0, trustedClicks: 0, mouseMoves: 0 };
        const widget = await hero_testing_1.Helpers.runHttpsServer(async (req, res) => {
            if (req.url.startsWith('/clicked')) {
                const params = new URL(req.url, 'https://x').searchParams;
                state.clicks += 1;
                if (params.get('trusted') === 'true')
                    state.trustedClicks += 1;
                state.mouseMoves = Number(params.get('moves'));
                return res.end('');
            }
            // like a real widget, the frame loads after the page's DOMContentLoaded
            await new Promise(resolve => setTimeout(resolve, 1e3));
            res.setHeader('content-type', 'text/html');
            res.end(`<html><body><div id="host" style="width:300px;height:65px"></div><script>
        let moves = 0;
        document.addEventListener('mousemove', () => (moves += 1));
        const root = document.getElementById('host').attachShadow({ mode: 'closed' });
        root.innerHTML = '<label style="display:block;padding:20px"><input type="checkbox" id="cb"> Verify you are human</label>';
        root.querySelector('input').addEventListener('click', event => {
          fetch('/clicked?trusted=' + event.isTrusted + '&moves=' + moves);
          ${solves ? "parent.postMessage('token-' + event.isTrusted, '*');" : ''}
        });
      </script></body></html>`);
        });
        const widgetUrl = `${widget.baseUrl}/widget`;
        const page = await hero_testing_1.Helpers.runHttpsServer((req, res) => {
            res.setHeader('content-type', 'text/html');
            res.end(`<html><body><h1>Sign in</h1>
        <form><input type="hidden" name="cf-turnstile-response" value="">
        <iframe src="${widgetUrl}" style="width:320px;height:80px;border:0"></iframe></form>
        <script>window.pageMoves = 0;
        document.addEventListener('mousemove', () => (window.pageMoves += 1));
        window.addEventListener('message', e => {
          document.querySelector('[name="cf-turnstile-response"]').value = e.data;
        });</script></body></html>`);
        });
        return { state, page };
    }
    test('clicks the checkbox in a closed shadow root once, with human input', async () => {
        const { state, page } = await runWidgetServers(true);
        const { tab } = await createTab();
        await tab.goto(`${page.baseUrl}/form`);
        await tab.waitForLoad('DomContentLoaded');
        const result = await tab.waitForChallenge({ timeoutMs: 20e3 });
        expect(result).toMatchObject({
            vendor: 'cloudflare',
            kind: 'widget',
            outcome: 'passed',
            didClick: true,
        });
        await new Promise(resolve => setTimeout(resolve, 200));
        expect(state.clicks).toBe(1);
        expect(state.trustedClicks).toBe(1);
        // the human emulator moves the mouse there first, along a path that can enter the widget's frame only
        // at its last point (the mouse starts at the page's top left corner, next to the frame)
        expect(state.mouseMoves).toBeGreaterThanOrEqual(1);
        const pageMoves = await tab.getJsValue('window.pageMoves', { world: 'main' });
        expect(pageMoves + state.mouseMoves).toBeGreaterThan(1);
    });
    test('a widget that does not clear after the click reports failed and is not clicked again', async () => {
        const { state, page } = await runWidgetServers(false);
        const { tab } = await createTab();
        await tab.goto(`${page.baseUrl}/form`);
        await tab.waitForLoad('DomContentLoaded');
        const result = await tab.waitForChallenge({ timeoutMs: 5e3 });
        expect(result).toMatchObject({ kind: 'widget', outcome: 'failed', didClick: true });
        expect(state.clicks).toBe(1);
    });
});
test('custom detectors and an onChallenge handler can be registered', async () => {
    const server = await hero_testing_1.Helpers.runHttpsServer((req, res) => {
        res.setHeader('x-test-challenge', 'yes');
        res.end('<html>blocked</html>');
    });
    const detector = {
        id: 'test-vendor',
        detect: input => input.document?.headers['x-test-challenge'] === 'yes'
            ? { vendor: 'test-vendor', kind: 'interstitial' }
            : null,
    };
    index_1.default.challengeDetectors = [new CloudflareChallengeDetector_1.default(), detector];
    const handler = jest.fn(async () => 'passed');
    index_1.default.onChallenge = handler;
    const { tab } = await createTab();
    await tab.goto(server.url);
    const result = await tab.waitForChallenge({ timeoutMs: 5e3 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0]).toMatchObject({
        vendor: 'test-vendor',
        kind: 'interstitial',
    });
    expect(result).toMatchObject({ vendor: 'test-vendor', outcome: 'passed', handledBy: 'handler' });
});
test('the Cloudflare detector reads headers, bodies and widget frames', () => {
    const detector = new CloudflareChallengeDetector_1.default();
    const document = { url: 'https://a.com/', statusCode: 200, headers: {}, body: '' };
    expect(detector.detect({ document, frames: [] })).toBe(null);
    expect(detector.detect({
        document: { ...document, headers: { 'CF-Mitigated': 'challenge' } },
        frames: [],
    })).toEqual({ vendor: 'cloudflare', kind: 'interstitial' });
    expect(detector.detect({
        document: { ...document, statusCode: 403, body: '<script>window._cf_chl_opt={}</script>' },
        frames: [],
    })).toEqual({ vendor: 'cloudflare', kind: 'interstitial' });
    // markers only count on an error status
    expect(detector.detect({ document: { ...document, body: 'window._cf_chl_opt' }, frames: [] })).toBe(null);
    expect(detector.detect({
        document,
        frames: [
            {
                frameId: 7,
                url: 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile/if/ov2/av0/rcv/abc',
            },
        ],
    })).toEqual({ vendor: 'cloudflare', kind: 'widget', frameId: 7 });
});
//# sourceMappingURL=challenges.test.js.map