"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_1 = require("../index");
const DataLoader_1 = require("../lib/DataLoader");
const BrowserEngineOptions_1 = require("../lib/BrowserEngineOptions");
const UserAgentOptions_1 = require("../lib/UserAgentOptions");
const Devices_1 = require("../lib/Devices");
const configureDeviceProfile_1 = require("../lib/helpers/configureDeviceProfile");
const selectUserAgentOption_1 = require("../lib/helpers/selectUserAgentOption");
const { captures, devices, screens, weights } = (0, Devices_1.getDeviceCatalog)();
// WebGL enums every capture must have (see devices/importProfileCapture.cjs)
const capturedParameters = [
    3379, 3386, 33901, 33902, 34024, 34047, 34076, 34921, 34930, 35660, 35661, 36347, 36348, 36349,
];
function userAgentOption(operatingSystemCleanName, major, chromeMajor = '158') {
    return {
        operatingSystemCleanName,
        operatingSystemVersion: { major, minor: '0' },
        browserVersion: { major: chromeMajor, minor: '0' },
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
    test.each(devices.map(x => [x.id, x]))('%s comes in products with real cores, memory and screens', (_, device) => {
        expect(device.configurations.length).toBeGreaterThan(0);
        for (const configuration of device.configurations) {
            expect(configuration.name).toBeTruthy();
            expect(configuration.sources.length).toBeGreaterThan(0);
            expect(configuration.hardwareConcurrency.length).toBeGreaterThan(0);
            expect(configuration.storageTib.length).toBeGreaterThan(0);
            for (const memory of configuration.memoryGb) {
                // Chrome reports powers of 2. How it rounds 24 GB is unmeasured.
                expect(Math.log2(memory) % 1).toBe(0);
                // at least 1 GB for every 2 threads
                expect(memory * 2).toBeGreaterThanOrEqual(Math.min(...configuration.hardwareConcurrency));
            }
            for (const id of configuration.screens) {
                expect(screens[id]).toBeTruthy();
                expect(id.startsWith(device.operatingSystem === 'mac-os' ? 'mac-' : 'windows-')).toBe(true);
            }
            // a product sold with a newer macOS than the chip's first Mac
            if (configuration.minOsVersion !== undefined && device.minOsVersion !== undefined) {
                expect(configuration.minOsVersion).toBeGreaterThanOrEqual(device.minOsVersion);
            }
        }
    });
    test('weights every core count and memory size the products have', () => {
        for (const device of devices) {
            const osWeights = weights[device.operatingSystem];
            for (const configuration of device.configurations) {
                for (const cores of configuration.hardwareConcurrency) {
                    expect(osWeights.hardwareConcurrency[cores]).toBeGreaterThan(0);
                }
                for (const memory of configuration.memoryGb) {
                    expect(osWeights.memoryGb[memory]).toBeGreaterThan(0);
                }
            }
        }
    });
    test('has no screen that every session used to have (1440 by 900 at ratio 1)', () => {
        for (const screen of Object.values(screens)) {
            expect(screen.width === 1440 && screen.height === 900 && screen.devicePixelRatio === 1).toBe(false);
        }
    });
});
describe('device memory and heap limit', () => {
    test('navigator.deviceMemory stops at 8 through Chrome 146, and at 32 from Chrome 147', () => {
        expect((0, Devices_1.reportedDeviceMemory)(16, 146)).toBe(8);
        expect((0, Devices_1.reportedDeviceMemory)(32, 130)).toBe(8);
        expect((0, Devices_1.reportedDeviceMemory)(8, 143)).toBe(8);
        expect((0, Devices_1.reportedDeviceMemory)(4, 143)).toBe(4);
        expect((0, Devices_1.reportedDeviceMemory)(16, 147)).toBe(16);
        expect((0, Devices_1.reportedDeviceMemory)(32, 158)).toBe(32);
        expect((0, Devices_1.reportedDeviceMemory)(64, 158)).toBe(32);
        expect((0, Devices_1.reportedDeviceMemory)(8, 158)).toBe(8);
        expect((0, Devices_1.reportedDeviceMemory)(1, 158)).toBe(2);
    });
    test('the heap limit follows the real profiles', () => {
        expect((0, Devices_1.jsHeapSizeLimit)(8, 130)).toBe(2_190_000_000);
        expect((0, Devices_1.jsHeapSizeLimit)(8, 135)).toBe(2_330_000_000);
        expect((0, Devices_1.jsHeapSizeLimit)(8, 158)).toBe(3_760_000_000);
        expect((0, Devices_1.jsHeapSizeLimit)(16, 130)).toBe(3_760_000_000);
        expect((0, Devices_1.jsHeapSizeLimit)(32, 158)).toBe(3_760_000_000);
        expect((0, Devices_1.jsHeapSizeLimit)(4, 158)).toBe(2_172_649_472);
    });
    test('memory sizes round to the values Chrome reports', () => {
        // values recorded by real Chrome (browser-profile-data) and by Chrome 158 on Linux
        expect((0, Devices_1.roundMemorySize)(1_048_864)).toBe(10_000_000);
        expect((0, Devices_1.roundMemorySize)(2_172_649_472)).toBe(2_190_000_000);
        expect((0, Devices_1.roundMemorySize)(4_395_630_592)).toBe(3_760_000_000);
        for (const recorded of [1_620_000_000, 2_190_000_000, 2_330_000_000, 3_760_000_000]) {
            expect((0, Devices_1.roundMemorySize)(recorded)).toBe(recorded);
        }
    });
    test('the heap limit is patched only where the machine running Chrome would report another limit', () => {
        const gib = 2 ** 30;
        // a 16 GB Mac (the OS reports a little less) and a device with 8 or 16 GB on Chrome 158
        expect((0, Devices_1.needsHeapSizeLimitPatch)(3_760_000_000, 158, 15.6 * gib, 'darwin')).toBe(false);
        expect((0, Devices_1.needsHeapSizeLimitPatch)(3_760_000_000, 158, 15.6 * gib, 'win32')).toBe(false);
        // a 4 GB device on that machine, or a 16 GB device on a 4 GB machine
        expect((0, Devices_1.needsHeapSizeLimitPatch)(2_172_649_472, 158, 15.6 * gib, 'darwin')).toBe(true);
        expect((0, Devices_1.needsHeapSizeLimitPatch)(3_760_000_000, 158, 3.8 * gib, 'darwin')).toBe(true);
        // an 8 GB machine before Chrome 144 had a smaller limit
        expect((0, Devices_1.needsHeapSizeLimitPatch)(3_760_000_000, 135, 7.7 * gib, 'darwin')).toBe(true);
        expect((0, Devices_1.needsHeapSizeLimitPatch)(undefined, 158, 3.8 * gib, 'darwin')).toBe(false);
        // Chrome on Linux reports 4395630592 on a 16 GB machine, where macOS and Windows report 3760000000 (#270)
        expect((0, Devices_1.needsHeapSizeLimitPatch)(3_760_000_000, 158, 15.6 * gib, 'linux')).toBe(true);
        expect((0, Devices_1.needsHeapSizeLimitPatch)(undefined, 158, 15.6 * gib, 'linux')).toBe(false);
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
describe('picking hardware', () => {
    test('every value comes from one product of the device', () => {
        for (const device of devices) {
            for (let i = 0; i < 100; i += 1) {
                const hardware = (0, Devices_1.pickHardware)(device);
                const configuration = device.configurations.find(x => x.name === hardware.configuration);
                expect(configuration.hardwareConcurrency).toContain(hardware.hardwareConcurrency);
                expect(configuration.memoryGb).toContain(hardware.memoryGb);
                expect(configuration.storageTib).toContain(hardware.storageTib);
                expect(configuration.screens).toContain(hardware.screenId);
                expect(hardware.screen).toBe(screens[hardware.screenId]);
            }
        }
    });
    test('only products that run the operating system version', () => {
        const intelMac = (0, Devices_1.getDevice)('mac-intel-uhd-630');
        for (let i = 0; i < 100; i += 1) {
            // macOS 26 doesn't run on the Mac mini (2018)
            expect((0, Devices_1.pickHardware)(intelMac, 26).configuration).toBe('MacBook Pro 16-inch (2019)');
        }
        const m2 = (0, Devices_1.getDevice)('mac-apple-m2');
        for (let i = 0; i < 100; i += 1) {
            // the MacBook Air 15-inch (M2) came with macOS 13
            expect((0, Devices_1.pickHardware)(m2, 12).configuration).not.toContain('15-inch');
        }
    });
});
describe('configureDeviceProfile', () => {
    const session = { userAgentOption: userAgentOption('windows', '11'), architecture: 'x86' };
    test.each([
        ['windows', '10', 'x86'],
        ['windows', '11', 'x86'],
        ['mac-os', '15', 'arm'],
        ['mac-os', '26', 'arm'],
        ['mac-os', '15', 'x86'],
    ])('every session on %s %s (%s) is one product of its device', (os, version, architecture) => {
        for (const chromeMajor of ['135', '158']) {
            for (let i = 0; i < 200; i += 1) {
                const deviceProfile = {};
                const hardware = (0, configureDeviceProfile_1.default)(deviceProfile, {
                    userAgentOption: userAgentOption(os, version, chromeMajor),
                    architecture,
                });
                const device = (0, Devices_1.getDevice)(deviceProfile.deviceId);
                expect(device.operatingSystem).toBe(os);
                expect(device.architecture).toBe(architecture);
                const configuration = device.configurations.find(x => x.name === hardware.configuration);
                expect(configuration.hardwareConcurrency).toContain(deviceProfile.hardwareConcurrency);
                expect(configuration.memoryGb).toContain(hardware.memoryGb);
                expect(deviceProfile.deviceMemory).toBe((0, Devices_1.reportedDeviceMemory)(hardware.memoryGb, Number(chromeMajor)));
                expect(deviceProfile.maxHeapSize).toBe((0, Devices_1.jsHeapSizeLimit)(hardware.memoryGb, Number(chromeMajor)));
                expect((0, Devices_1.hasConfiguration)(device, deviceProfile.hardwareConcurrency, deviceProfile.deviceMemory, Number(chromeMajor))).toBe(true);
                expect(configuration.storageTib).toContain(deviceProfile.deviceStorageTib);
            }
        }
    });
    test('keeps the cores and memory a caller sets', () => {
        const deviceProfile = { hardwareConcurrency: 4, deviceMemory: 2 };
        (0, configureDeviceProfile_1.default)(deviceProfile, session);
        expect(deviceProfile.hardwareConcurrency).toBe(4);
        expect(deviceProfile.deviceMemory).toBe(2);
        expect(deviceProfile.maxHeapSize).toBe((0, Devices_1.jsHeapSizeLimit)(2, 158));
    });
    test('without a device for the operating system, cores and memory still go together', () => {
        for (let i = 0; i < 100; i += 1) {
            const deviceProfile = {};
            expect((0, configureDeviceProfile_1.default)(deviceProfile)).toBeUndefined();
            expect(deviceProfile.deviceMemory * 2).toBeGreaterThanOrEqual(Math.min(deviceProfile.hardwareConcurrency, 16));
        }
    });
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
        // the rest still comes from a device
        expect((0, Devices_1.getDevice)(deviceProfile.deviceId).operatingSystem).toBe('windows');
        expect(deviceProfile.hardwareConcurrency).toBeGreaterThan(0);
    });
    test('keeps the device of a restored user profile', () => {
        const first = {};
        (0, configureDeviceProfile_1.default)(first, session);
        const restored = JSON.parse(JSON.stringify(first));
        (0, configureDeviceProfile_1.default)(restored, session);
        expect(restored).toEqual(first);
    });
    test('replaces the device of a user profile saved before the catalog, once', () => {
        const logs = [];
        const logger = { info: (...args) => logs.push(args), warn: () => null };
        // what every session got before: one GPU, and cores and memory drawn one by one
        const deviceProfile = {
            webGlParameters: { 37445: 'Intel Inc.', 37446: 'Intel Iris OpenGL Engine' },
            hardwareConcurrency: 24,
            deviceMemory: 2,
            maxHeapSize: 1620000000,
            deviceStorageTib: 16,
            rtt: 50,
        };
        expect((0, Devices_1.isLegacyDefaultGpu)(deviceProfile.webGlParameters)).toBe(true);
        (0, configureDeviceProfile_1.default)(deviceProfile, { ...session, logger });
        expect(deviceProfile.webGlParameters[37446]).toContain('Direct3D11');
        expect(logs).toHaveLength(1);
        expect((0, Devices_1.isLegacyDefaultGpu)(deviceProfile.webGlParameters)).toBe(false);
        const device = (0, Devices_1.getDevice)(deviceProfile.deviceId);
        expect((0, Devices_1.hasConfiguration)(device, deviceProfile.hardwareConcurrency, deviceProfile.deviceMemory, 158)).toBe(true);
        expect(deviceProfile.deviceStorageTib).toBeLessThanOrEqual(2);
        expect(deviceProfile.rtt).toBe(50);
        const restored = JSON.parse(JSON.stringify(deviceProfile));
        (0, configureDeviceProfile_1.default)(restored, { ...session, logger });
        expect(restored).toEqual(deviceProfile);
        expect(logs).toHaveLength(1);
    });
});
//# sourceMappingURL=devices.test.js.map