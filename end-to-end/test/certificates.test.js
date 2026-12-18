"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_core_1 = require("@stag-org/hero-core");
const hero_testing_1 = require("@stag-org/hero-testing");
const env_1 = require("@stag-org/unblocked-agent-mitm/env");
let envAllowInsecure;
beforeAll(async () => {
    // The test suite accepts invalid certificates (see jest.setupPerTest.js). These tests check the real default.
    envAllowInsecure = env_1.default.allowInsecure;
    env_1.default.allowInsecure = undefined;
    const core = new hero_core_1.default();
    hero_testing_1.Helpers.onClose(core.close, true);
});
afterAll(async () => {
    env_1.default.allowInsecure = envAllowInsecure;
    await hero_testing_1.Helpers.afterAll();
});
afterEach(hero_testing_1.Helpers.afterEach);
describe('website certificates', () => {
    it('rejects goto with the certificate error by default', async () => {
        // the test server's certificate is self-signed and names no host
        const server = await hero_testing_1.Helpers.runHttpsServer((req, res) => res.end('<html>Loaded</html>'));
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        const error = await hero.goto(server.url).catch(err => err);
        expect(error).toBeInstanceOf(Error);
        expect(error.name).toBe('CertificateError');
        expect(error.message).toMatch(/^net::ERR_CERT_/);
        expect(error.message).toContain('localhost');
    });
    it('loads the page when the session sets allowInsecureCertificates', async () => {
        const server = await hero_testing_1.Helpers.runHttpsServer((req, res) => res.end('<html><body>Loaded</body></html>'));
        const hero = new hero_testing_1.Hero({ allowInsecureCertificates: true });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const resource = await hero.goto(server.url);
        expect(await resource.response.statusCode).toBe(200);
        await hero.waitForPaintingStable();
        expect(await hero.document.body.textContent).toBe('Loaded');
    });
});
//# sourceMappingURL=certificates.test.js.map