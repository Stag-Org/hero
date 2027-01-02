import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IHttpSocketAgent from '@stag-org/unblocked-specification/agent/net/IHttpSocketAgent';
import BrowserEmulator, { defaultConfig } from '../index';
import IBrowserEmulatorConfig from '../interfaces/IBrowserEmulatorConfig';

// What the emulator sets up for a session before its first page
const logger = TestLogger.forTest(module);
const originalResolver = BrowserEmulator.geoIpResolver;
const munich = { timezoneId: 'Europe/Berlin', countryCode: 'DE' };
const proxyUrl = 'http://127.0.0.1:1';

beforeEach(Helpers.beforeEach);
afterAll(Helpers.afterAll);
afterEach(async () => {
  BrowserEmulator.geoIpResolver = originalResolver;
  await Helpers.afterEach();
});

async function setUp(
  profile: Record<string, any>,
  config?: IBrowserEmulatorConfig,
): Promise<BrowserEmulator> {
  const emulator = new BrowserEmulator({ logger, options: {}, ...profile }, config);
  emulator.configure(emulator.emulationProfile);
  await emulator.onHttpAgentInitialized(null as unknown as IHttpSocketAgent);
  return emulator;
}

describe('the host IP lookup after a failure', () => {
  async function startService(): Promise<{ url: string; requests: number; isDown: boolean }> {
    const service = { url: '', requests: 0, isDown: true };
    const server = await Helpers.runHttpServer({
      handler: (req, res) => {
        service.requests += 1;
        res.statusCode = service.isDown ? 503 : 200;
        res.end('203.0.113.7');
      },
    });
    service.url = `http://127.0.0.1:${server.port}/`;
    return service;
  }

  async function timezoneWith(ipLookupService: string): Promise<string | undefined> {
    const emulator = await setUp({ upstreamProxyIpMask: { ipLookupService } });
    return emulator.emulationProfile.timezoneId;
  }

  const hostTimezoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const geoTimezoneId = hostTimezoneId === 'Asia/Tokyo' ? 'America/Chicago' : 'Asia/Tokyo';
  beforeEach(() => {
    BrowserEmulator.geoIpResolver = { lookup: () => ({ timezoneId: geoTimezoneId }) };
  });

  test('is paused for that service only', async () => {
    const down = await startService();
    const healthy = await startService();
    healthy.isDown = false;

    expect(await timezoneWith(down.url)).toBe(hostTimezoneId);
    expect(await timezoneWith(healthy.url)).toBe(geoTimezoneId);
    // the one that failed is not asked again yet
    expect(await timezoneWith(down.url)).toBe(hostTimezoneId);
    expect(down.requests).toBe(1);
  });

  test('starts again once another session got an answer', async () => {
    const service = await startService();
    expect(await timezoneWith(service.url)).toBe(hostTimezoneId);

    service.isDown = false;
    await setUp({
      upstreamProxyUrl: proxyUrl,
      upstreamProxyIpMask: { ipLookupService: service.url, proxyIp: '198.51.100.9' },
    });
    expect(await timezoneWith(service.url)).toBe(geoTimezoneId);
  });
});

describe('upstreamProxyIpMask', () => {
  test("looked-up IPs stay out of the caller's object", async () => {
    BrowserEmulator.geoIpResolver = null;
    const server = await Helpers.runHttpServer({ handler: (req, res) => res.end('203.0.113.7') });
    const ipLookupService = `http://127.0.0.1:${server.port}/`;
    const mask = { ipLookupService, proxyIp: '198.51.100.9' };
    const emulator = await setUp({ upstreamProxyUrl: proxyUrl, upstreamProxyIpMask: mask });
    expect(emulator.emulationProfile.upstreamProxyIpMask).toEqual({
      ipLookupService,
      publicIp: '203.0.113.7',
      proxyIp: '198.51.100.9',
    });
    expect(mask).toEqual({ ipLookupService, proxyIp: '198.51.100.9' });
  });

  async function pageScript(webrtc: IBrowserEmulatorConfig['webrtc']): Promise<string> {
    BrowserEmulator.geoIpResolver = null;
    const emulator = await setUp(
      {
        upstreamProxyUrl: proxyUrl,
        upstreamProxyIpMask: { publicIp: '203.0.113.7', proxyIp: '198.51.100.9' },
      },
      { ...defaultConfig, webrtc },
    );
    // @ts-expect-error: protected
    return emulator.domOverridesBuilder.build('page').script;
  }

  test('masks WebRTC by default', async () => {
    const script = await pageScript(true);
    expect(script).toContain('newDocumentScript_webrtc');
    expect(script).toContain('198.51.100.9');
  });

  // the page scripts hold the locale's voices, so they can only be built once the locale is known (O12.12)
  test.each([true, { localIp: '192.0.2.1', proxyIp: '192.0.2.2' }])(
    'speech voices follow the locale of the proxy IP (webrtc: %j)',
    async webrtc => {
      const config = { ...defaultConfig, webrtc } as IBrowserEmulatorConfig;
      const mask = { publicIp: '203.0.113.7', proxyIp: '198.51.100.9' };
      const session = {
        upstreamProxyUrl: proxyUrl,
        upstreamProxyIpMask: mask,
        // macOS has German voices. The Windows profiles only have American ones
        customEmulatorConfig: { userAgentSelector: '~ mac' },
      };
      const voicesScript = (emulator: BrowserEmulator): string => {
        // @ts-expect-error: protected
        const { script } = emulator.domOverridesBuilder.build('page');
        const start = script.indexOf('newDocumentScript_speechSynthesis__getVoices');
        expect(start).toBeGreaterThan(-1);
        const end = script.indexOf('newDocumentScript_', start + 20);
        return script.slice(start, end === -1 ? undefined : end);
      };

      BrowserEmulator.geoIpResolver = { lookup: () => munich };
      const fromIp = await setUp({ ...session, localeFromIp: true }, config);
      const { userAgentOption, locale } = fromIp.emulationProfile;
      expect(locale).toMatch(/^de-DE/);
      const german = await setUp({ ...session, userAgentOption, locale }, config);
      const american = await setUp({ ...session, userAgentOption, locale: 'en-US' }, config);

      expect(voicesScript(fromIp)).toBe(voicesScript(german));
      expect(voicesScript(fromIp)).not.toBe(voicesScript(american));
    },
  );

  test('webrtc: false keeps the script out', async () => {
    expect(await pageScript(false)).not.toContain('newDocumentScript_webrtc');
  });

  test('webrtc arguments replace the looked-up IPs', async () => {
    const script = await pageScript({ localIp: '192.0.2.1', proxyIp: '192.0.2.2' });
    expect(script).toContain('192.0.2.2');
    expect(script).not.toContain('198.51.100.9');
  });
});

describe('localeFromIp in native mode', () => {
  const native = {
    options: { emulation: 'native' },
    upstreamProxyIpMask: { publicIp: '203.0.113.7' },
  };
  beforeEach(() => {
    BrowserEmulator.geoIpResolver = { lookup: () => munich };
  });

  test('a page reports the country language', async () => {
    const pool = new Pool({ plugins: [BrowserEmulator] });
    Helpers.needsClosing.push(pool);
    await pool.start();
    const agent = pool.createAgent({
      logger,
      options: {
        emulation: 'native',
        localeFromIp: true,
        upstreamProxyIpMask: { publicIp: '203.0.113.7' },
      },
    });
    Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    expect(await page.evaluate('navigator.languages')).toEqual(['de-DE', 'de', 'en-US', 'en']);
    expect(await page.evaluate('Intl.DateTimeFormat().resolvedOptions().locale')).toBe('de-DE');
  });

  test("keeps Chrome's own locale when it is off, and the caller's when there is one", async () => {
    const off = await setUp(native);
    expect(off.emulationProfile.locale).toBeUndefined();
    const chosen = await setUp({ ...native, localeFromIp: true, locale: 'fr-FR,fr' });
    expect(chosen.emulationProfile.locale).toBe('fr-FR,fr');
  });
});

describe("a caller's browserEngine", () => {
  test('is launched, with a user agent of its version', () => {
    const browserEngine = BrowserEmulator.default();
    browserEngine.userDataDir = '/tmp/my-profile';
    const profile: any = { logger, browserEngine };
    expect(BrowserEmulator.shouldActivate(profile)).toBe(true);
    expect(profile.browserEngine).toBe(browserEngine);
    expect(profile.userAgentOption.browserVersion.major).toBe(
      browserEngine.fullVersion.split('.')[0],
    );
  });

  test('is kept with a user agent selector, and without data for its version', () => {
    const browserEngine = { ...BrowserEmulator.default(), fullVersion: '1.0.0.0' };
    for (const userAgentSelector of ['~ windows = 11', undefined]) {
      const profile: any = { logger, browserEngine, customEmulatorConfig: { userAgentSelector } };
      expect(BrowserEmulator.shouldActivate(profile)).toBe(true);
      expect(profile.browserEngine).toBe(browserEngine);
      expect(profile.userAgentOption).toBeTruthy();
    }
  });
});

// hero.request leaves the client hints empty for the emulator to fill in
test.each(['Document', undefined])(
  'native mode fills in the client hints of a request Hero makes (%s)',
  async resourceType => {
    BrowserEmulator.geoIpResolver = null;
    const emulator = await setUp({ options: { emulation: 'native' } });
    const resource = {
      isSSL: true,
      isServerHttp2: false,
      method: 'GET',
      originType: 'none',
      resourceType,
      requestHeaders: {
        Host: 'example.com',
        Connection: 'keep-alive',
        'sec-ch-ua': '',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '',
        'Upgrade-Insecure-Requests': '1',
        'User-Agent': emulator.userAgentString,
        Accept: '*/*',
        'X-Empty': '',
      },
    } as unknown as IHttpResourceLoadDetails;
    emulator.beforeHttpRequest(resource);
    const headers = resource.requestHeaders;
    const platform =
      { win32: 'Windows', darwin: 'macOS' }[process.platform as 'win32' | 'darwin'] ?? 'Linux';
    expect(headers['sec-ch-ua-platform']).toBe(`"${platform}"`);
    expect(headers['sec-ch-ua']).toMatch(/"Google Chrome";v="\d+"/);
    expect(headers['sec-ch-ua-mobile']).toBe('?0');
    expect(headers['X-Empty']).toBe('');
  },
);
