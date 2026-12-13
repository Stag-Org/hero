import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import { defaultBrowserEngine } from '../index';
import DataLoader from '../lib/DataLoader';
import BrowserEngineOptions from '../lib/BrowserEngineOptions';
import UserAgentOptions from '../lib/UserAgentOptions';
import {
  findDevices,
  getDevice,
  getDeviceCatalog,
  isLegacyDefaultGpu,
  pickDevice,
} from '../lib/Devices';
import configureDeviceProfile from '../lib/helpers/configureDeviceProfile';
import selectUserAgentOption from '../lib/helpers/selectUserAgentOption';

const { captures, devices } = getDeviceCatalog();

// WebGL enums every capture must have (see devices/importProfileCapture.cjs)
const capturedParameters = [
  3379, 3386, 33901, 33902, 34024, 34047, 34076, 34921, 34930, 35660, 35661, 36347, 36348, 36349,
];

function userAgentOption(operatingSystemCleanName: string, major: string): IUserAgentOption {
  return {
    operatingSystemCleanName,
    operatingSystemVersion: { major, minor: '0' },
  } as IUserAgentOption;
}

describe('the device catalog', () => {
  test('has unique ids and a source for every device', () => {
    expect(new Set(devices.map(x => x.id)).size).toBe(devices.length);
    for (const device of devices) {
      expect(device.sources.length).toBeGreaterThan(0);
      expect(device.weight).toBeGreaterThan(0);
    }
  });

  test.each(Object.keys(captures))('capture %s is complete', id => {
    const { webGl, source } = captures[id];
    expect(source).toBeTruthy();
    expect(Object.keys(webGl.parameters).map(Number).sort()).toEqual(
      [...capturedParameters].sort(),
    );
    expect(webGl.extensions).toContain('WEBGL_debug_renderer_info');
    expect(Object.keys(webGl.shaderPrecisionFormats)).toHaveLength(12);
  });

  test.each(devices.map(x => [x.id, x] as const))('%s has a GPU that fits it', (_, device) => {
    expect(captures[device.gpu.capture]).toBeTruthy();
    // Chrome: vendor "Google Inc. (Intel)", renderer "ANGLE (Intel, ...)"
    const vendor = device.gpu.vendor.match(/^Google Inc\. \((.+)\)$/)?.[1];
    expect(vendor).toBeTruthy();
    expect(device.gpu.renderer.startsWith(`ANGLE (${vendor}, `)).toBe(true);

    if (device.operatingSystem === 'windows') {
      expect(device.gpu.renderer).toMatch(/Direct3D11 vs_5_0 ps_5_0, D3D11\)$/);
    } else {
      expect(device.gpu.renderer).toContain('ANGLE Metal Renderer');
      expect(vendor === 'Apple').toBe(device.architecture === 'arm');
    }
    expect(device.gpu.renderer).not.toMatch(/SwiftShader|Basic Render|llvmpipe/);
  });
});

describe('picking a device', () => {
  const dataLoader = new DataLoader();
  const userAgentOptions = new UserAgentOptions(
    dataLoader,
    new BrowserEngineOptions(dataLoader, process.env.ULX_DEFAULT_BROWSER_ID),
  );
  const options = userAgentOptions.installedOptions.filter(
    x => x.browserId === defaultBrowserEngine.id,
  );

  test.each([...new Set(options.map(x => x.operatingSystemId))])(
    'every operating system of the default Chrome has a device (%s)',
    osId => {
      const [, name, version] = osId.match(/^(mac-os|windows)-(.+)$/);
      const chromeMajor = Number(defaultBrowserEngine.version.major);
      const option = selectUserAgentOption(
        `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & ${
          name === 'mac-os' ? 'mac' : 'windows'
        } = ${version.replace(/-/g, '.')}`,
        userAgentOptions,
      );
      const architecture =
        dataLoader.as(option).userAgentHints?.jsHighEntropyHints?.architecture ?? 'x86';
      const found = findDevices({
        operatingSystem: option.operatingSystemCleanName,
        operatingSystemVersion: Number(option.operatingSystemVersion.major),
        architecture,
      });
      expect(found.length).toBeGreaterThan(0);
    },
  );

  test('only devices of the operating system, version and architecture', () => {
    for (let i = 0; i < 200; i += 1) {
      const macOs13 = pickDevice({
        operatingSystem: 'mac-os',
        operatingSystemVersion: 13,
        architecture: 'arm',
      });
      expect(['mac-apple-m1', 'mac-apple-m2']).toContain(macOs13.id);

      const windows = pickDevice({ operatingSystem: 'windows', architecture: 'x86' });
      expect(windows.operatingSystem).toBe('windows');
    }
    expect(
      findDevices({ operatingSystem: 'mac-os', operatingSystemVersion: 27, architecture: 'x86' }),
    ).toEqual([]);
    expect(pickDevice({ operatingSystem: 'linux' })).toBeUndefined();
  });

  test('more common devices more often', () => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 2000; i += 1) {
      const { id } = pickDevice({ operatingSystem: 'windows', architecture: 'x86' });
      counts[id] = (counts[id] ?? 0) + 1;
    }
    const mostCommon = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    expect(mostCommon).toBe('windows-intel-iris-xe-9a49');
  });
});

describe('configureDeviceProfile', () => {
  const session = { userAgentOption: userAgentOption('windows', '11'), architecture: 'x86' };

  test('gives a session the GPU of one device', () => {
    const deviceProfile: IDeviceProfile = {};
    configureDeviceProfile(deviceProfile, session);
    const device = getDevice(deviceProfile.deviceId);
    const capture = captures[device.gpu.capture];
    expect(deviceProfile.webGlParameters).toEqual({
      ...capture.webGl.parameters,
      ...device.gpu.parameters,
      37445: device.gpu.vendor,
      37446: device.gpu.renderer,
    });
    expect(deviceProfile.webGlExtensions).toEqual(capture.webGl.extensions);
    expect(deviceProfile.webGlShaderPrecisionFormats).toEqual(capture.webGl.shaderPrecisionFormats);
  });

  test('uses the device a caller names', () => {
    const deviceProfile: IDeviceProfile = { deviceId: 'windows-nvidia-rtx-4060-2882' };
    configureDeviceProfile(deviceProfile, session);
    expect(deviceProfile.webGlParameters[37446]).toContain('RTX 4060');
    // ANGLE reports one vertex uniform vector less on NVIDIA
    expect(deviceProfile.webGlParameters[36347]).toBe(4095);
  });

  test("keeps the caller's GPU", () => {
    const webGlParameters = { 37445: 'Google Inc. (AMD)', 37446: 'ANGLE (AMD, custom)' };
    const deviceProfile: IDeviceProfile = { webGlParameters };
    configureDeviceProfile(deviceProfile, session);
    expect(deviceProfile.webGlParameters).toBe(webGlParameters);
    expect(deviceProfile.deviceId).toBeUndefined();
  });

  test('keeps the device of a restored user profile', () => {
    const first: IDeviceProfile = {};
    configureDeviceProfile(first, session);
    const restored: IDeviceProfile = JSON.parse(JSON.stringify(first));
    configureDeviceProfile(restored, session);
    expect(restored).toEqual(first);
  });

  test('replaces the GPU every session had before the catalog, once', () => {
    const logs: any[] = [];
    const logger = { info: (...args) => logs.push(args), warn: () => null } as any;
    const deviceProfile: IDeviceProfile = {
      webGlParameters: { 37445: 'Intel Inc.', 37446: 'Intel Iris OpenGL Engine' },
    };
    expect(isLegacyDefaultGpu(deviceProfile.webGlParameters)).toBe(true);
    configureDeviceProfile(deviceProfile, { ...session, logger });
    expect(deviceProfile.webGlParameters[37446]).toContain('Direct3D11');
    expect(logs).toHaveLength(1);
    expect(isLegacyDefaultGpu(deviceProfile.webGlParameters)).toBe(false);
  });
});
