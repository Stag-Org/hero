"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const env_1 = require("@stag-org/unblocked-agent-mitm/env");
const MitmProxy_1 = require("@stag-org/unblocked-agent-mitm/lib/MitmProxy");
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const https = require("https");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const index_1 = require("../index");
let koa;
let pool;
let envAllowInsecure;
// a certificate authority that no root store trusts
let untrustedCa;
beforeAll(async () => {
    // The test suite accepts invalid certificates (see jest.setupPerTest.js). These tests check the real default.
    envAllowInsecure = env_1.default.allowInsecure;
    env_1.default.allowInsecure = undefined;
    const caDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-untrusted-ca-'));
    untrustedCa = MitmProxy_1.default.createCertificateGenerator(undefined, caDir);
    unblocked_agent_testing_1.Helpers.onClose(() => {
        untrustedCa.close();
        Fs.rmSync(caDir, { recursive: true, force: true });
    }, true);
    koa = await unblocked_agent_testing_1.Helpers.runKoaServer(true);
    pool = new index_1.Pool(unblocked_agent_testing_1.BrowserUtils.newPoolOptions);
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
});
afterAll(async () => {
    env_1.default.allowInsecure = envAllowInsecure;
    await unblocked_agent_testing_1.Helpers.afterAll();
});
beforeEach(() => {
    unblocked_agent_testing_1.TestLogger.testNumber += 1;
});
afterEach(unblocked_agent_testing_1.Helpers.afterEach);
async function runServerWithCertificateFor(certificateHost, handler = (req, res) => res.end('<html><body>Loaded</body></html>')) {
    const { cert, key } = await untrustedCa.getCertificate(certificateHost);
    if (!cert || !key)
        throw new Error(`No certificate was made for ${certificateHost}.`);
    const server = https.createServer({ cert, key }, handler).listen(0).unref();
    await new Promise(resolve => server.once('listening', resolve));
    const port = server.address().port;
    const close = () => {
        server.closeAllConnections();
        return new Promise(resolve => server.close(() => resolve()));
    };
    unblocked_agent_testing_1.Helpers.onClose(close);
    return {
        isClosing: false,
        on: server.on.bind(server),
        close,
        server,
        baseUrl: `https://localhost:${port}`,
        url: `https://localhost:${port}/`,
    };
}
async function gotoError(url, options = {}) {
    const agent = pool.createAgent({ logger: unblocked_agent_testing_1.TestLogger.forTest(module), options });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    return await page.goto(url).then(() => null, error => error);
}
describe('website certificates', () => {
    it('refuses a certificate from an untrusted authority by default', async () => {
        const server = await runServerWithCertificateFor('localhost');
        const error = (await gotoError(server.url));
        expect(error).toBeTruthy();
        expect(error.name).toBe('CertificateError');
        expect(error.code).toBe('ERR_CERT_AUTHORITY_INVALID');
        expect(error.message).toContain('net::ERR_CERT_AUTHORITY_INVALID');
        expect(error.message).toContain('localhost');
    });
    it('refuses a certificate for another host by default', async () => {
        const server = await runServerWithCertificateFor('wrong-host.example');
        const error = (await gotoError(server.url));
        expect(error).toBeTruthy();
        expect(error.name).toBe('CertificateError');
        // Linux checks the host name first. The Windows and macOS verifiers can report the untrusted authority first.
        if (process.platform === 'linux') {
            expect(error.code).toBe('ERR_CERT_COMMON_NAME_INVALID');
        }
        else {
            expect(['ERR_CERT_COMMON_NAME_INVALID', 'ERR_CERT_AUTHORITY_INVALID']).toContain(error.code);
        }
    });
    it('fails subresources with an invalid certificate like Chrome', async () => {
        const server = await runServerWithCertificateFor('localhost', (req, res) => {
            res.setHeader('content-type', 'application/javascript');
            res.end('window.scriptRan = true;');
        });
        koa.get('/invalid-cert-subresources', ctx => {
            ctx.body = `<html><body><script>
window.results = {};
const script = document.createElement('script');
script.src = '${server.baseUrl}/script.js';
script.onload = () => (window.results.script = 'load');
script.onerror = () => (window.results.script = 'error');
document.body.appendChild(script);
fetch('${server.baseUrl}/fetch', { mode: 'no-cors' }).then(
  () => (window.results.fetch = 'resolved'),
  error => (window.results.fetch = error.name),
);
</script></body></html>`;
        });
        const agent = pool.createAgent({ logger: unblocked_agent_testing_1.TestLogger.forTest(module) });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        // recorded to explain a failure
        const proxyErrors = [];
        agent.mitmRequestSession.on('http-error', ({ request, error }) => proxyErrors.push(`${request.request?.url}: ${error?.name} ${error?.message}`));
        const page = await agent.newPage();
        await page.goto(`${koa.baseUrl}/invalid-cert-subresources`);
        for (let i = 0; i < 100; i += 1) {
            const isDone = await page.evaluate('window.results?.script !== undefined && window.results?.fetch !== undefined');
            if (isDone)
                break;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        const results = await page.evaluate('({ ...window.results, scriptRan: window.scriptRan === true })');
        expect({ results, proxyErrors }).toMatchObject({
            results: { script: 'error', fetch: 'TypeError', scriptRan: false },
        });
    });
    it('accepts an invalid certificate when a session opts out', async () => {
        const server = await runServerWithCertificateFor('localhost');
        const agent = pool.createAgent({
            logger: unblocked_agent_testing_1.TestLogger.forTest(module),
            options: { allowInsecureCertificates: true },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        const resource = await page.goto(server.url);
        expect(resource.response.statusCode).toBe(200);
        await page.waitForLoad(Location_1.LocationStatus.DomContentLoaded);
        expect(await page.evaluate('document.body.textContent')).toBe('Loaded');
    });
    it('lets a session setting override ULX_MITM_ALLOW_INSECURE', async () => {
        const server = await runServerWithCertificateFor('localhost');
        env_1.default.allowInsecure = true;
        try {
            const agent = pool.createAgent({ logger: unblocked_agent_testing_1.TestLogger.forTest(module) });
            unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
            const page = await agent.newPage();
            const resource = await page.goto(server.url);
            expect(resource.response.statusCode).toBe(200);
            const error = (await gotoError(server.url, {
                allowInsecureCertificates: false,
            }));
            expect(error?.name).toBe('CertificateError');
        }
        finally {
            env_1.default.allowInsecure = undefined;
        }
    });
});
//# sourceMappingURL=certificates.test.js.map