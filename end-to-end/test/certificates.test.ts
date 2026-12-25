import HeroCore from '@stag-org/hero-core';
import { Helpers, Hero } from '@stag-org/hero-testing';
import env from '@stag-org/unblocked-agent-mitm/env';

let envAllowInsecure: boolean | undefined;
beforeAll(async () => {
  // The test suite accepts invalid certificates (see vitest.setupPerTest.js). These tests check the real default.
  envAllowInsecure = env.allowInsecure;
  env.allowInsecure = undefined;
  const core = new HeroCore();
  Helpers.onClose(core.close, true);
});
afterAll(async () => {
  env.allowInsecure = envAllowInsecure;
  await Helpers.afterAll();
});
afterEach(Helpers.afterEach);

describe('website certificates', () => {
  it('rejects goto with the certificate error by default', async () => {
    // the test server's certificate is self-signed and names no host
    const server = await Helpers.runHttpsServer((req, res) => res.end('<html>Loaded</html>'));
    const hero = new Hero();
    Helpers.needsClosing.push(hero);

    const error = await hero.goto(server.url).catch(err => err);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('CertificateError');
    expect(error.message).toMatch(/^net::ERR_CERT_/);
    expect(error.message).toContain('localhost');
  });

  it('loads the page when the session sets allowInsecureCertificates', async () => {
    const server = await Helpers.runHttpsServer((req, res) =>
      res.end('<html><body>Loaded</body></html>'),
    );
    const hero = new Hero({ allowInsecureCertificates: true });
    Helpers.needsClosing.push(hero);

    const resource = await hero.goto(server.url);
    expect(await resource.response.statusCode).toBe(200);
    await hero.waitForPaintingStable();
    expect(await hero.document.body.textContent).toBe('Loaded');
  });
});
