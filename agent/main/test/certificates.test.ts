import { BrowserUtils, Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer, ITestHttpServer } from '@stag-org/unblocked-agent-testing/helpers';
import env from '@stag-org/unblocked-agent-mitm/env';
import MitmProxy from '@stag-org/unblocked-agent-mitm/lib/MitmProxy';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import * as https from 'https';
import { AddressInfo } from 'net';
import { RequestListener } from 'http';
import { LocationStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import { Pool } from '../index';

let koa: ITestKoaServer;
let pool: Pool;
let envAllowInsecure: boolean | undefined;
// a certificate authority that no root store trusts
let untrustedCa: ReturnType<typeof MitmProxy.createCertificateGenerator>;

beforeAll(async () => {
  // The test suite accepts invalid certificates (see vitest.setupPerTest.js). These tests check the real default.
  envAllowInsecure = env.allowInsecure;
  env.allowInsecure = undefined;
  const caDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-untrusted-ca-'));
  untrustedCa = MitmProxy.createCertificateGenerator(undefined, caDir);
  Helpers.onClose(() => {
    untrustedCa.close();
    Fs.rmSync(caDir, { recursive: true, force: true });
  }, true);
  koa = await Helpers.runKoaServer(true);
  pool = new Pool(BrowserUtils.newPoolOptions);
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
});

afterAll(async () => {
  env.allowInsecure = envAllowInsecure;
  await Helpers.afterAll();
});
beforeEach(() => {
  TestLogger.testNumber += 1;
});
afterEach(Helpers.afterEach);

async function runServerWithCertificateFor(
  certificateHost: string,
  handler: RequestListener = (req, res) => res.end('<html><body>Loaded</body></html>'),
): Promise<ITestHttpServer<https.Server>> {
  const { cert, key } = await untrustedCa.getCertificate(certificateHost);
  if (!cert || !key) throw new Error(`No certificate was made for ${certificateHost}.`);
  const server = https.createServer({ cert, key }, handler).listen(0).unref();
  await new Promise(resolve => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const close = (): Promise<void> => {
    server.closeAllConnections();
    return new Promise<void>(resolve => server.close(() => resolve()));
  };
  Helpers.onClose(close);
  return {
    isClosing: false,
    on: server.on.bind(server),
    close,
    server,
    baseUrl: `https://localhost:${port}`,
    url: `https://localhost:${port}/`,
  } as any;
}

async function gotoError(
  url: string,
  options: { allowInsecureCertificates?: boolean } = {},
): Promise<Error> {
  const agent = pool.createAgent({ logger: TestLogger.forTest(module), options });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  return await page.goto(url).then(
    () => null,
    error => error,
  );
}

describe('website certificates', () => {
  it('refuses a certificate from an untrusted authority by default', async () => {
    const server = await runServerWithCertificateFor('localhost');
    const error = (await gotoError(server.url)) as Error & { code?: string };
    expect(error).toBeTruthy();
    expect(error.name).toBe('CertificateError');
    expect(error.code).toBe('ERR_CERT_AUTHORITY_INVALID');
    expect(error.message).toContain('net::ERR_CERT_AUTHORITY_INVALID');
    expect(error.message).toContain('localhost');
  });

  it('refuses a certificate for another host by default', async () => {
    const server = await runServerWithCertificateFor('wrong-host.example');
    const error = (await gotoError(server.url)) as Error & { code?: string };
    expect(error).toBeTruthy();
    expect(error.name).toBe('CertificateError');
    // Linux checks the host name first. The Windows and macOS verifiers can report the untrusted authority first.
    if (process.platform === 'linux') {
      expect(error.code).toBe('ERR_CERT_COMMON_NAME_INVALID');
    } else {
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
    const agent = pool.createAgent({ logger: TestLogger.forTest(module) });
    Helpers.needsClosing.push(agent);
    // recorded to explain a failure
    const proxyErrors: string[] = [];
    agent.mitmRequestSession.on('http-error', ({ request, error }) =>
      proxyErrors.push(`${request.request?.url}: ${error?.name} ${error?.message}`),
    );
    const page = await agent.newPage();
    await page.goto(`${koa.baseUrl}/invalid-cert-subresources`);
    for (let i = 0; i < 100; i += 1) {
      const isDone = await page.evaluate<boolean>(
        'window.results?.script !== undefined && window.results?.fetch !== undefined',
      );
      if (isDone) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const results = await page.evaluate<any>(
      '({ ...window.results, scriptRan: window.scriptRan === true })',
    );
    expect({ results, proxyErrors }).toMatchObject({
      results: { script: 'error', fetch: 'TypeError', scriptRan: false },
    });
  });

  it('accepts an invalid certificate when a session opts out', async () => {
    const server = await runServerWithCertificateFor('localhost');
    const agent = pool.createAgent({
      logger: TestLogger.forTest(module),
      options: { allowInsecureCertificates: true },
    });
    Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    const resource = await page.goto(server.url);
    expect(resource!.response!.statusCode).toBe(200);
    await page.waitForLoad(LocationStatus.DomContentLoaded);
    expect(await page.evaluate('document.body.textContent')).toBe('Loaded');
  });

  it('lets a session setting override ULX_MITM_ALLOW_INSECURE', async () => {
    const server = await runServerWithCertificateFor('localhost');
    env.allowInsecure = true;
    try {
      const agent = pool.createAgent({ logger: TestLogger.forTest(module) });
      Helpers.needsClosing.push(agent);
      const page = await agent.newPage();
      const resource = await page.goto(server.url);
      expect(resource!.response!.statusCode).toBe(200);

      const error = (await gotoError(server.url, {
        allowInsecureCertificates: false,
      })) as Error & { code?: string };
      expect(error?.name).toBe('CertificateError');
    } finally {
      env.allowInsecure = undefined;
    }
  });
});
