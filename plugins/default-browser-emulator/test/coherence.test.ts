/* eslint jest/expect-expect: ["warn", { "assertFunctionNames": ["expect", "assertChecks"] }] */
/**
 * Does each session describe one device that exists? Bot detectors don't need to know which value is
 * fake: they read the same fact from several places (the page, an iframe, a worker, the request headers)
 * and flag a session when two disagree, or when the values together describe no real machine.
 *
 * One session runs for each operating system the default Chrome has emulator data for. Its page, iframe
 * and worker are read with test/assets/identityCollector.ts.
 *
 * A known gap is marked test.failing and names the issue that fixes it (#18 tracks them all). Such a test
 * passes while its body fails. When a fix makes the body pass, the test fails until the marker is removed.
 *
 * Linux only (one page load per operating system). v26/coherence.cjs prints the same values for any url.
 */
import { isDeepStrictEqual } from 'util';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestHttpServer } from '@stag-org/unblocked-agent-testing/helpers';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import BrowserEmulator, { defaultBrowserEngine } from '../index';
import DataLoader from '../lib/DataLoader';
import BrowserEngineOptions from '../lib/BrowserEngineOptions';
import UserAgentOptions from '../lib/UserAgentOptions';
import selectUserAgentOption from '../lib/helpers/selectUserAgentOption';
import configureDeviceProfile from '../lib/helpers/configureDeviceProfile';
import { getDevice, getDeviceCatalog, hasConfiguration, roundMemorySize } from '../lib/Devices';
import buildUserAgentData, { isPlaceholderBrand } from '../lib/helpers/buildUserAgentData';
import {
  collectedHeaderSets,
  collectorPageScript,
  createCollectorRequestHandler,
  expectedHeaders,
  flattenReading,
  formatIdentityTable,
  getHeader,
  ICollectedSurfaces,
  ICollectorRequests,
  IHeaderPairs,
  ISurfaceReading,
  IWebGlReading,
} from './assets/identityCollector';

const describeOnLinux = process.platform === 'linux' ? describe : describe.skip;
const logger = TestLogger.forTest(module);

const dataLoader = new DataLoader();
const browserEngineOptions = new BrowserEngineOptions(
  dataLoader,
  process.env.ULX_DEFAULT_BROWSER_ID,
);
const userAgentOptions = new UserAgentOptions(dataLoader, browserEngineOptions);
const chromeMajor = Number(defaultBrowserEngine!.version.major);

// one user agent (and so one emulator data folder) per operating system, eg mac-os-15, windows-11
const operatingSystemIds = [
  ...new Set(
    userAgentOptions.installedOptions
      .filter(x => x.browserId === defaultBrowserEngine!.id)
      .map(x => x.operatingSystemId),
  ),
].sort();

// the hints a site can ask getHighEntropyValues for
const highEntropyHints = [
  'architecture',
  'bitness',
  'formFactors',
  'fullVersionList',
  'model',
  'platformVersion',
  'uaFullVersion',
  'wow64',
];

let pool: Pool;
let server: ITestHttpServer<any>;
const requests: ICollectorRequests = {};
let sessionCounter = 0;

interface IIdentity {
  id: number;
  osId: string;
  userAgentOption: IUserAgentOption;
  timezoneId: string;
  deviceProfile: IDeviceProfile;
  // what real Chrome reported on this operating system (user-agent-hints.json of the emulator data)
  collectedHints: {
    jsHighEntropyHints: Record<string, any>;
    documentHeaders?: Record<string, string>;
  };
  collected: ICollectedSurfaces;
  headerSets: Record<string, IHeaderPairs>;
}

interface ICheck {
  name: string;
  ok: boolean;
  detail?: any;
}

beforeAll(async () => {
  if (process.platform !== 'linux') return;
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  server = await Helpers.runHttpsServer(createCollectorRequestHandler(requests), true);
});
afterAll(Helpers.afterAll);

function selectorFor(osId: string): string {
  const [, name, version] = osId.match(/^(mac-os|windows)-(.+)$/)!;
  return `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & ${
    name === 'mac-os' ? 'mac' : 'windows'
  } = ${version.replace(/-/g, '.')}`;
}

async function collectIdentity(osId: string, deviceProfile?: IDeviceProfile): Promise<IIdentity> {
  sessionCounter += 1;
  const id = sessionCounter;
  const agent = pool.createAgent({
    logger,
    customEmulatorConfig: { userAgentSelector: selectorFor(osId) },
    deviceProfile,
  });
  try {
    const page = await agent.newPage();
    await page.goto(`${server.baseUrl}/coherence/page?id=${id}`);
    await page.waitForLoad(LoadStatus.DomContentLoaded);
    const collected = await page.evaluate<ICollectedSurfaces>(collectorPageScript(id));
    const { userAgentOption, timezoneId } = agent.emulationProfile;
    return {
      id,
      osId,
      userAgentOption: userAgentOption!,
      timezoneId: timezoneId!,
      deviceProfile: agent.emulationProfile.deviceProfile!,
      collectedHints: dataLoader.as(userAgentOption!).userAgentHints as any,
      collected,
      headerSets: collectedHeaderSets(collected, requests, id),
    };
  } finally {
    await agent.close();
  }
}

/**
 * Throws one error listing every failed check, followed by the values of all four surfaces.
 */
function assertChecks(identity: IIdentity, checks: ICheck[]): void {
  const failed = checks.filter(x => !x.ok);
  if (!failed.length) return;
  const lines = failed.map(
    x => `  - ${x.name}${x.detail === undefined ? '' : `: ${JSON.stringify(x.detail)}`}`,
  );
  throw new Error(
    `${identity.osId} (${identity.userAgentOption?.string}):\n${lines.join('\n')}\n\n${formatIdentityTable(
      identity.collected,
      identity.headerSets,
    )}`,
  );
}

function equalCheck(name: string, actual: any, expected: any): ICheck {
  return { name, ok: isDeepStrictEqual(actual, expected), detail: { actual, expected } };
}

function surfacesOf(identity: IIdentity): ISurfaceReading[] {
  const { page, iframe, worker } = identity.collected;
  return [page, iframe, worker].filter((x): x is ISurfaceReading => !!x);
}

function webGlReadings(identity: IIdentity): [string, IWebGlReading][] {
  const readings: [string, IWebGlReading][] = [];
  for (const surface of surfacesOf(identity)) {
    for (const type of ['webgl', 'webgl2'] as const) {
      readings.push([`${surface.surface} ${type}`, surface[type] as IWebGlReading]);
    }
  }
  return readings;
}

// WebGL enum values (as Chrome 158 defines them) of the parameters the catalog captures, by name as
// the collector reads them
const webGlParameterNames: Record<string, string> = {
  3379: 'MAX_TEXTURE_SIZE',
  3386: 'MAX_VIEWPORT_DIMS',
  33901: 'ALIASED_POINT_SIZE_RANGE',
  33902: 'ALIASED_LINE_WIDTH_RANGE',
  34024: 'MAX_RENDERBUFFER_SIZE',
  34047: 'MAX_TEXTURE_MAX_ANISOTROPY_EXT',
  34076: 'MAX_CUBE_MAP_TEXTURE_SIZE',
  34921: 'MAX_VERTEX_ATTRIBS',
  34930: 'MAX_TEXTURE_IMAGE_UNITS',
  35660: 'MAX_VERTEX_TEXTURE_IMAGE_UNITS',
  35661: 'MAX_COMBINED_TEXTURE_IMAGE_UNITS',
  36347: 'MAX_VERTEX_UNIFORM_VECTORS',
  36348: 'MAX_VARYING_VECTORS',
  36349: 'MAX_FRAGMENT_UNIFORM_VECTORS',
  35632: 'FRAGMENT_SHADER',
  35633: 'VERTEX_SHADER',
  36336: 'LOW_FLOAT',
  36337: 'MEDIUM_FLOAT',
  36338: 'HIGH_FLOAT',
  36339: 'LOW_INT',
  36340: 'MEDIUM_INT',
  36341: 'HIGH_INT',
};

function parseBrandHeader(
  header: string | undefined,
): { brand: string; version: string }[] | undefined {
  if (!header) return undefined;
  return [...header.matchAll(/"([^"]*)";v="([^"]*)"/g)].map(([, brand, version]) => ({
    brand,
    version,
  }));
}

describeOnLinux.each(operatingSystemIds)('a session emulating %s', osId => {
  let identity: IIdentity;
  beforeAll(async () => {
    identity = await collectIdentity(osId);
  }, 60e3);

  test('collects every surface', () => {
    const { collected } = identity;
    assertChecks(identity, [
      { name: 'iframe was read', ok: !!collected.iframe },
      { name: 'worker was read', ok: !!collected.worker },
      { name: 'page fetch headers were read', ok: !!collected.headers?.length },
      { name: 'worker fetch headers were read', ok: !!collected.worker?.headers?.length },
      {
        name: 'no errors',
        ok: ![...collected.errors, ...surfacesOf(identity).flatMap(x => x.errors)].length,
      },
    ]);
  });

  test('every surface reports the same values', () => {
    const page = flattenReading(identity.collected.page, true);
    const checks: ICheck[] = [];
    for (const surface of [identity.collected.iframe, identity.collected.worker]) {
      if (!surface) continue;
      const other = flattenReading(surface, true);
      for (const [path, value] of Object.entries(page)) {
        if (path === 'time.dateString') continue;
        // workers have no screen or performance.memory
        if (
          surface.surface === 'worker' &&
          (path.startsWith('screen.') || path === 'hardware.jsHeapSizeLimit')
        ) {
          continue;
        }
        // an iframe has its own viewport
        if (surface.surface === 'iframe' && /^screen\.inner(Width|Height)$/.test(path)) continue;
        if (other[path] !== value) {
          checks.push({
            name: `${surface.surface} ${path}`,
            ok: false,
            detail: { page: value, [surface.surface]: other[path] },
          });
        }
      }
    }
    assertChecks(identity, checks);
  });

  test('request headers carry the same values as JavaScript', () => {
    const { page, iframe, worker } = identity.collected;
    const checks: ICheck[] = [];
    for (const [setName, headers] of Object.entries(identity.headerSets)) {
      let reading = page;
      if (setName.startsWith('iframe')) reading = iframe ?? page;
      if (setName.startsWith('worker')) reading = { ...(worker ?? page), screen: undefined };
      for (const [name, value] of Object.entries(expectedHeaders(reading))) {
        // viewport hints describe the document that made the request
        if (/viewport/.test(name) && setName !== 'page fetch') continue;
        const actual = getHeader(headers, name);
        if (actual === undefined) continue;
        checks.push(equalCheck(`${setName}: ${name}`, actual, value));
      }
      const acceptLanguage = getHeader(headers, 'accept-language');
      if (acceptLanguage !== undefined) {
        checks.push({
          name: `${setName}: accept-language starts with navigator.language`,
          ok: acceptLanguage.startsWith(page.language),
          detail: { acceptLanguage, language: page.language },
        });
      }
    }
    // a site that sends Accept-CH gets these on later requests. Without them the checks above prove little.
    for (const setName of ['page fetch', 'iframe document']) {
      for (const name of [
        'sec-ch-ua',
        'sec-ch-ua-arch',
        'sec-ch-ua-bitness',
        'sec-ch-ua-form-factors',
        'sec-ch-ua-full-version-list',
        'sec-ch-ua-mobile',
        'sec-ch-ua-model',
        'sec-ch-ua-platform',
        'sec-ch-ua-platform-version',
        'sec-ch-ua-wow64',
        'sec-ch-dpr',
        'sec-ch-device-memory',
        'device-memory',
      ]) {
        checks.push({
          name: `${setName} has ${name}`,
          ok: getHeader(identity.headerSets[setName], name) !== undefined,
        });
      }
    }
    assertChecks(identity, checks);
  });

  test('Intl, Date and navigator agree on language and timezone', () => {
    const checks: ICheck[] = [];
    for (const surface of surfacesOf(identity)) {
      const { time } = surface;
      const sign = time.offset > 0 ? '-' : '+';
      const hours = String(Math.floor(Math.abs(time.offset) / 60)).padStart(2, '0');
      const minutes = String(Math.abs(time.offset) % 60).padStart(2, '0');
      checks.push(
        equalCheck(
          `${surface.surface}: Intl locale is navigator.language`,
          time.locale,
          surface.language,
        ),
        equalCheck(
          `${surface.surface}: timezone is the session's`,
          time.timeZone,
          identity.timezoneId,
        ),
        equalCheck(
          `${surface.surface}: getTimezoneOffset matches the timezone`,
          time.offset,
          time.offsetOfTimeZone,
        ),
        {
          name: `${surface.surface}: Date string carries the same offset`,
          ok: time.dateString.includes(`GMT${sign}${hours}${minutes}`),
          detail: time.dateString,
        },
      );
    }
    assertChecks(identity, checks);
  });

  test('WebGL hides the unmasked GPU until a page asks for it', () => {
    assertChecks(
      identity,
      webGlReadings(identity)
        .map(([name, gl]) => [
          equalCheck(`${name}: before getExtension`, gl.unmaskedBeforeExtension, {
            vendor: null,
            renderer: null,
          }),
          equalCheck(
            `${name}: in a context that didn't ask, after another one did`,
            gl.unmaskedInOtherContext,
            { vendor: null, renderer: null },
          ),
        ])
        .flat(),
    );
  });

  test('getHighEntropyValues returns the keys of real Chrome, in its order', () => {
    // Chrome always returns brands, mobile and platform, plus the requested hints, in alphabetical order
    // (a WebIDL dictionary).
    const expectedKeys = [...new Set([...highEntropyHints, 'brands', 'mobile', 'platform'])].sort();
    const checks: ICheck[] = [];
    for (const surface of surfacesOf(identity)) {
      checks.push(
        equalCheck(
          `${surface.surface}: keys`,
          surface.userAgentData!.highEntropyKeys,
          expectedKeys,
        ),
        equalCheck(
          `${surface.surface}: keys with no hints asked for`,
          surface.userAgentData!.highEntropyWithNoHintsKeys,
          ['brands', 'mobile', 'platform'],
        ),
      );
    }
    assertChecks(identity, checks);
  });

  test('client hints report the collected architecture, bitness and Windows release', () => {
    const collected = identity.collectedHints?.jsHighEntropyHints ?? {};
    const checks: ICheck[] = [];
    for (const surface of surfacesOf(identity)) {
      const high = surface.userAgentData!.highEntropy;
      checks.push(
        equalCheck(
          `${surface.surface}: architecture`,
          high.architecture,
          collected.architecture ?? 'x86',
        ),
        equalCheck(`${surface.surface}: bitness`, high.bitness, collected.bitness ?? '64'),
        equalCheck(
          `${surface.surface}: formFactors`,
          high.formFactors,
          collected.formFactors ?? ['Desktop'],
        ),
      );
      // Windows: the release real Chrome reported (see buildUserAgentData)
      if (osId.startsWith('windows') && collected.platformVersion) {
        checks.push(
          equalCheck(
            `${surface.surface}: platformVersion`,
            high.platformVersion,
            collected.platformVersion,
          ),
        );
      }
    }
    const expected = expectedHeaders(identity.collected.page);
    for (const setName of ['page fetch', 'iframe document']) {
      for (const name of ['sec-ch-ua-arch', 'sec-ch-ua-bitness', 'sec-ch-ua-form-factors']) {
        checks.push(
          equalCheck(
            `${setName}: ${name}`,
            getHeader(identity.headerSets[setName], name),
            expected[name],
          ),
        );
      }
    }
    assertChecks(identity, checks);
  });

  test('every real brand in fullVersionList has the same full version', () => {
    const checks: ICheck[] = [];
    const lists: [string, { brand: string; version: string }[]][] = surfacesOf(identity).map(x => [
      x.surface,
      x.userAgentData!.highEntropy.fullVersionList,
    ]);
    for (const setName of ['page fetch', 'iframe document']) {
      lists.push([
        `${setName} header`,
        parseBrandHeader(getHeader(identity.headerSets[setName], 'sec-ch-ua-full-version-list'))!,
      ]);
    }
    const uaFullVersion = identity.collected.page.userAgentData!.highEntropy.uaFullVersion;
    for (const [name, list] of lists) {
      for (const { brand, version } of list ?? []) {
        if (isPlaceholderBrand(brand)) continue;
        checks.push(equalCheck(`${name}: ${brand}`, version, uaFullVersion));
      }
    }
    checks.push({
      name: 'uaFullVersion has four parts',
      ok: /^\d+\.\d+\.\d+\.\d+$/.test(uaFullVersion),
      detail: uaFullVersion,
    });
    assertChecks(identity, checks);
  });

  test('the GPU fits the operating system and architecture', () => {
    const isWindows = osId.startsWith('windows');
    const architecture = identity.collectedHints?.jsHighEntropyHints?.architecture ?? 'x86';
    const checks: ICheck[] = [];
    for (const [name, gl] of webGlReadings(identity)) {
      const vendor = gl.unmaskedVendor ?? '';
      const renderer = gl.unmaskedRenderer ?? '';
      checks.push(
        {
          name: `${name}: vendor is "Google Inc. (...)"`,
          ok: vendor.startsWith('Google Inc. ('),
          detail: vendor,
        },
        {
          name: `${name}: renderer is "ANGLE (...)"`,
          ok: renderer.startsWith('ANGLE ('),
          detail: renderer,
        },
      );
      if (isWindows) {
        checks.push({
          name: `${name}: Direct3D on Windows`,
          ok: renderer.includes('Direct3D'),
          detail: renderer,
        });
      } else {
        checks.push({
          name: `${name}: no Direct3D on macOS`,
          ok: !renderer.includes('Direct3D'),
          detail: renderer,
        });
        checks.push({
          name: `${name}: ${architecture === 'arm' ? 'an Apple GPU on Apple silicon' : 'no Apple GPU on an Intel Mac'}`,
          ok: renderer.includes('Apple') === (architecture === 'arm'),
          detail: renderer,
        });
      }
    }
    assertChecks(identity, checks);
  });

  test('the GPU is a catalog device of this operating system, in every context', () => {
    const { deviceProfile, userAgentOption } = identity;
    const device = getDevice(deviceProfile.deviceId);
    const architecture = identity.collectedHints?.jsHighEntropyHints?.architecture ?? 'x86';
    const checks: ICheck[] = [
      { name: 'device is in the catalog', ok: !!device, detail: deviceProfile.deviceId },
      equalCheck(
        'device operating system',
        device?.operatingSystem,
        userAgentOption.operatingSystemCleanName,
      ),
      equalCheck('device architecture', device?.architecture, architecture),
    ];
    for (const [name, gl] of webGlReadings(identity)) {
      checks.push(
        equalCheck(`${name}: vendor`, gl.unmaskedVendor, device?.gpu.vendor),
        equalCheck(`${name}: renderer`, gl.unmaskedRenderer, device?.gpu.renderer),
      );
    }
    assertChecks(identity, checks);
  });

  test('WebGL reports the limits, extensions and shader precision of the device', () => {
    const { deviceProfile } = identity;
    const checks: ICheck[] = [];
    for (const [name, gl] of webGlReadings(identity)) {
      for (const [enumValue, value] of Object.entries(deviceProfile.webGlParameters ?? {})) {
        const parameterName = webGlParameterNames[enumValue];
        if (!parameterName) continue;
        checks.push(equalCheck(`${name}: ${parameterName}`, gl.parameters[parameterName], value));
      }
      for (const [key, format] of Object.entries(deviceProfile.webGlShaderPrecisionFormats ?? {})) {
        const [shaderType, precisionType] = key.split(',');
        const label = `${webGlParameterNames[shaderType]}.${webGlParameterNames[precisionType]}`;
        checks.push(equalCheck(`${name}: precision ${label}`, gl.shaderPrecision[label], format));
      }
      if (name.endsWith('webgl')) {
        // only those the device has. Ones the host's Chrome lacks can't be added.
        const deviceExtensions = new Set(deviceProfile.webGlExtensions);
        checks.push({
          name: `${name}: extensions the device doesn't have`,
          ok: gl.extensions.every(x => deviceExtensions.has(x)),
          detail: gl.extensions.filter(x => !deviceExtensions.has(x)),
        });
      }
    }
    assertChecks(identity, checks);
  });

  test('cores, memory, heap and screen are those of one product of the device', () => {
    const { deviceProfile, userAgentOption } = identity;
    const device = getDevice(deviceProfile.deviceId);
    const page = identity.collected.page;
    const checks: ICheck[] = [
      {
        name: 'the session has a catalog device',
        ok: !!device,
        detail: deviceProfile.deviceId,
      },
    ];
    if (device) {
      checks.push({
        name: 'cores and memory are a product of the device',
        ok: hasConfiguration(
          device,
          page.hardware.hardwareConcurrency,
          page.hardware.deviceMemory,
          chromeMajor,
        ),
        detail: {
          hardwareConcurrency: page.hardware.hardwareConcurrency,
          deviceMemory: page.hardware.deviceMemory,
          configurations: device.configurations.map(x => x.name),
        },
      });
      const { screens } = getDeviceCatalog();
      const s = page.screen;
      const screenIds = device.configurations
        .filter(
          x =>
            !(Number(userAgentOption.operatingSystemVersion.major) < x.minOsVersion!) &&
            !(Number(userAgentOption.operatingSystemVersion.major) > x.maxOsVersion!),
        )
        .flatMap(x => x.screens);
      checks.push({
        name: 'the screen is one of the device',
        ok: screenIds.some(id => {
          const screen = screens[id];
          return (
            screen.width === s!.width &&
            screen.height === s!.height &&
            screen.devicePixelRatio === s!.devicePixelRatio &&
            screen.colorDepth === s!.colorDepth
          );
        }),
        detail: {
          screen: [s!.width, s!.height, s!.devicePixelRatio, s!.colorDepth],
          device: screenIds,
        },
      });
    }
    checks.push(
      {
        // read late, so precise: the host's own limit when it rounds to the emulated one (navigator.deviceMemory.ts)
        name: 'jsHeapSizeLimit rounds to the emulated limit',
        ok:
          roundMemorySize(page.hardware.jsHeapSizeLimit) ===
          roundMemorySize(deviceProfile.maxHeapSize!),
        detail: { actual: page.hardware.jsHeapSizeLimit, expected: deviceProfile.maxHeapSize },
      },
      {
        name: `navigator.deviceMemory is a value Chrome ${chromeMajor} reports`,
        ok: (chromeMajor >= 147 ? [2, 4, 8, 16, 32] : [0.25, 0.5, 1, 2, 4, 8]).includes(
          page.hardware.deviceMemory,
        ),
        detail: page.hardware.deviceMemory,
      },
    );
    assertChecks(identity, checks);
  });

  test('the window fits inside the available screen', () => {
    const checks: ICheck[] = [];
    for (const surface of surfacesOf(identity)) {
      const s = surface.screen;
      if (!s) continue;
      checks.push(
        {
          name: `${surface.surface}: outerWidth <= availWidth`,
          ok: s.outerWidth <= s.availWidth,
          detail: [s.outerWidth, s.availWidth],
        },
        {
          name: `${surface.surface}: outerHeight <= availHeight`,
          ok: s.outerHeight <= s.availHeight,
          detail: [s.outerHeight, s.availHeight],
        },
        {
          name: `${surface.surface}: window left and right edges are on the available screen`,
          ok: s.screenX >= s.availLeft && s.screenX + s.outerWidth <= s.availLeft + s.availWidth,
          detail: {
            screenX: s.screenX,
            outerWidth: s.outerWidth,
            availLeft: s.availLeft,
            availWidth: s.availWidth,
          },
        },
        {
          name: `${surface.surface}: window top and bottom edges are on the available screen`,
          ok: s.screenY >= s.availTop && s.screenY + s.outerHeight <= s.availTop + s.availHeight,
          detail: {
            screenY: s.screenY,
            outerHeight: s.outerHeight,
            availTop: s.availTop,
            availHeight: s.availHeight,
          },
        },
      );
    }
    assertChecks(identity, checks);
  });
});

describeOnLinux('the devices sessions can be given', () => {
  test('every platformVersion a session can report is real for its operating system', () => {
    // https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11
    // Windows 10 releases report 1.0.0 to 10.0.0, Windows 11 13.0.0 and above.
    const invalid: string[] = [];
    for (const osId of operatingSystemIds) {
      const seen = new Set<string>();
      // the user agent is chosen at random, so draw often enough to see every option
      for (let i = 0; i < 200; i += 1) {
        const userAgentOption = selectUserAgentOption(selectorFor(osId), userAgentOptions);
        seen.add(
          buildUserAgentData(userAgentOption, dataLoader.as(userAgentOption))!.platformVersion,
        );
      }
      for (const version of seen) {
        const major = Number(version.split('.')[0]);
        let ok = /^\d+\.\d+\.\d+$/.test(version);
        if (osId === 'windows-10') ok &&= major >= 1 && major <= 10;
        if (osId === 'windows-11') ok &&= major >= 13;
        if (!ok) invalid.push(`${osId}: ${version}`);
      }
    }
    expect(invalid).toEqual([]);
  });

  test('cores and memory describe a machine that exists', () => {
    // pairs no real machine has: fewer than 1 GB for every 2 cores. navigator.deviceMemory is capped
    // (8 through Chrome 146, 32 from Chrome 147), so the cap is exempt.
    const memoryCap = chromeMajor >= 147 ? 32 : 8;
    const impossible = new Set<string>();
    for (const osId of operatingSystemIds) {
      for (let i = 0; i < 100; i += 1) {
        const userAgentOption = selectUserAgentOption(selectorFor(osId), userAgentOptions);
        const deviceProfile: IDeviceProfile = {};
        configureDeviceProfile(deviceProfile, {
          userAgentOption,
          architecture: buildUserAgentData(userAgentOption, dataLoader!.as(userAgentOption))!
            .architecture,
        });
        const { hardwareConcurrency, deviceMemory } = deviceProfile;
        if (deviceMemory! < memoryCap && deviceMemory! * 2 < hardwareConcurrency!) {
          impossible.add(`${osId}: ${hardwareConcurrency} cores with ${deviceMemory} GB`);
        }
      }
    }
    expect([...impossible]).toEqual([]);
  });

  describe('with cores and memory set by the caller', () => {
    let identity: IIdentity;
    beforeAll(async () => {
      identity = await collectIdentity(operatingSystemIds[0], {
        deviceMemory: 2,
        hardwareConcurrency: 4,
      });
    }, 60e3);

    test('every surface reports them', () => {
      assertChecks(
        identity,
        surfacesOf(identity).flatMap(surface => [
          equalCheck(
            `${surface.surface}: hardwareConcurrency`,
            surface.hardware.hardwareConcurrency,
            4,
          ),
          equalCheck(`${surface.surface}: deviceMemory`, surface.hardware.deviceMemory, 2),
        ]),
      );
    });

    test('Device-Memory headers equal navigator.deviceMemory', () => {
      const checks: ICheck[] = [];
      for (const setName of ['page fetch', 'iframe document']) {
        for (const name of ['device-memory', 'sec-ch-device-memory']) {
          checks.push(
            equalCheck(`${setName}: ${name}`, getHeader(identity.headerSets[setName], name), '2'),
          );
        }
      }
      assertChecks(identity, checks);
    });
  });
});
