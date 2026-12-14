"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_1 = require("../index");
const DataLoader_1 = require("../lib/DataLoader");
const BrowserEngineOptions_1 = require("../lib/BrowserEngineOptions");
const UserAgentOptions_1 = require("../lib/UserAgentOptions");
const Devices_1 = require("../lib/Devices");
const configureDeviceProfile_1 = require("../lib/helpers/configureDeviceProfile");
const selectUserAgentOption_1 = require("../lib/helpers/selectUserAgentOption");
const { captures, devices } = (0, Devices_1.getDeviceCatalog)();
// WebGL enums every capture must have (see devices/importProfileCapture.cjs)
const capturedParameters = [
    3379, 3386, 33901, 33902, 34024, 34047, 34076, 34921, 34930, 35660, 35661, 36347, 36348, 36349,
];
function userAgentOption(operatingSystemCleanName, major) {
    return {
        operatingSystemCleanName,
        operatingSystemVersion: { major, minor: '0' },
    };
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
        expect(Object.keys(webGl.parameters).map(Number).sort()).toEqual([...capturedParameters].sort());
        expect(webGl.extensions).toContain('WEBGL_debug_renderer_info');
        expect(Object.keys(webGl.shaderPrecisionFormats)).toHaveLength(12);
    });
    test.each(devices.map(x => [x.id, x]))('%s has a GPU that fits it', (_, device) => {
        expect(captures[device.gpu.capture]).toBeTruthy();
        // Chrome: vendor "Google Inc. (Intel)", renderer "ANGLE (Intel, ...)"
        const vendor = device.gpu.vendor.match(/^Google Inc\. \((.+)\)$/)?.[1];
        expect(vendor).toBeTruthy();
        expect(device.gpu.renderer.startsWith(`ANGLE (${vendor}, `)).toBe(true);
        if (device.operatingSystem === 'windows') {
            expect(device.gpu.renderer).toMatch(/Direct3D11 vs_5_0 ps_5_0, D3D11\)$/);
        }
        else {
            expect(device.gpu.renderer).toContain('ANGLE Metal Renderer');
            expect(vendor === 'Apple').toBe(device.architecture === 'arm');
        }
        expect(device.gpu.renderer).not.toMatch(/SwiftShader|Basic Render|llvmpipe/);
    });
});
describe('picking a device', () => {
    const dataLoader = new DataLoader_1.default();
    const userAgentOptions = new UserAgentOptions_1.default(dataLoader, new BrowserEngineOptions_1.default(dataLoader, process.env.ULX_DEFAULT_BROWSER_ID));
    const options = userAgentOptions.installedOptions.filter(x => x.browserId === index_1.defaultBrowserEngine.id);
    test.each([...new Set(options.map(x => x.operatingSystemId))])('every operating system of the default Chrome has a device (%s)', osId => {
        const [, name, version] = osId.match(/^(mac-os|windows)-(.+)$/);
        const chromeMajor = Number(index_1.defaultBrowserEngine.version.major);
        const option = (0, selectUserAgentOption_1.default)(`~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & ${name === 'mac-os' ? 'mac' : 'windows'} = ${version.replace(/-/g, '.')}`, userAgentOptions);
        const architecture = dataLoader.as(option).userAgentHints?.jsHighEntropyHints?.architecture ?? 'x86';
        const found = (0, Devices_1.findDevices)({
            operatingSystem: option.operatingSystemCleanName,
            operatingSystemVersion: Number(option.operatingSystemVersion.major),
            architecture,
        });
        expect(found.length).toBeGreaterThan(0);
    });
    test('only devices of the operating system, version and architecture', () => {
        for (let i = 0; i < 200; i += 1) {
            const macOs13 = (0, Devices_1.pickDevice)({
                operatingSystem: 'mac-os',
                operatingSystemVersion: 13,
                architecture: 'arm',
            });
            expect(['mac-apple-m1', 'mac-apple-m2']).toContain(macOs13.id);
            const windows = (0, Devices_1.pickDevice)({ operatingSystem: 'windows', architecture: 'x86' });
            expect(windows.operatingSystem).toBe('windows');
        }
        expect((0, Devices_1.findDevices)({ operatingSystem: 'mac-os', operatingSystemVersion: 27, architecture: 'x86' })).toEqual([]);
        expect((0, Devices_1.pickDevice)({ operatingSystem: 'linux' })).toBeUndefined();
    });
    test('more common devices more often', () => {
        const counts = {};
        for (let i = 0; i < 2000; i += 1) {
            const { id } = (0, Devices_1.pickDevice)({ operatingSystem: 'windows', architecture: 'x86' });
            counts[id] = (counts[id] ?? 0) + 1;
        }
        const mostCommon = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
        expect(mostCommon).toBe('windows-intel-iris-xe-9a49');
    });
});
describe('configureDeviceProfile', () => {
    const session = { userAgentOption: userAgentOption('windows', '11'), architecture: 'x86' };
    test('gives a session the GPU of one device', () => {
        const deviceProfile = {};
        (0, configureDeviceProfile_1.default)(deviceProfile, session);
        const device = (0, Devices_1.getDevice)(deviceProfile.deviceId);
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
        const deviceProfile = { deviceId: 'windows-nvidia-rtx-4060-2882' };
        (0, configureDeviceProfile_1.default)(deviceProfile, session);
        expect(deviceProfile.webGlParameters[37446]).toContain('RTX 4060');
        // ANGLE reports one vertex uniform vector less on NVIDIA
        expect(deviceProfile.webGlParameters[36347]).toBe(4095);
    });
    test("keeps the caller's GPU", () => {
        const webGlParameters = { 37445: 'Google Inc. (AMD)', 37446: 'ANGLE (AMD, custom)' };
        const deviceProfile = { webGlParameters };
        (0, configureDeviceProfile_1.default)(deviceProfile, session);
        expect(deviceProfile.webGlParameters).toBe(webGlParameters);
        expect(deviceProfile.deviceId).toBeUndefined();
    });
    test('keeps the device of a restored user profile', () => {
        const first = {};
        (0, configureDeviceProfile_1.default)(first, session);
        const restored = JSON.parse(JSON.stringify(first));
        (0, configureDeviceProfile_1.default)(restored, session);
        expect(restored).toEqual(first);
    });
    test('replaces the GPU every session had before the catalog, once', () => {
        const logs = [];
        const logger = { info: (...args) => logs.push(args), warn: () => null };
        const deviceProfile = {
            webGlParameters: { 37445: 'Intel Inc.', 37446: 'Intel Iris OpenGL Engine' },
        };
        expect((0, Devices_1.isLegacyDefaultGpu)(deviceProfile.webGlParameters)).toBe(true);
        (0, configureDeviceProfile_1.default)(deviceProfile, { ...session, logger });
        expect(deviceProfile.webGlParameters[37446]).toContain('Direct3D11');
        expect(logs).toHaveLength(1);
        expect((0, Devices_1.isLegacyDefaultGpu)(deviceProfile.webGlParameters)).toBe(false);
    });
});
//# sourceMappingURL=devices.test.js.map