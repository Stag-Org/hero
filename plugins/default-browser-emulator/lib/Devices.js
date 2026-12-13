"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNMASKED_RENDERER_WEBGL = exports.UNMASKED_VENDOR_WEBGL = void 0;
exports.getDeviceCatalog = getDeviceCatalog;
exports.findDevices = findDevices;
exports.pickDevice = pickDevice;
exports.pickHardware = pickHardware;
exports.hasConfiguration = hasConfiguration;
exports.reportedDeviceMemory = reportedDeviceMemory;
exports.jsHeapSizeLimit = jsHeapSizeLimit;
exports.getDevice = getDevice;
exports.applyDevice = applyDevice;
exports.isLegacyDefaultGpu = isLegacyDefaultGpu;
const Fs = require("fs");
const Path = require("path");
// WebGL enums of WEBGL_debug_renderer_info
exports.UNMASKED_VENDOR_WEBGL = 37445;
exports.UNMASKED_RENDERER_WEBGL = 37446;
let catalog;
/**
 * The real devices a session can report, from devices/devices.json. See devices/README.md for where
 * the values come from and how to add a device.
 */
function getDeviceCatalog() {
    catalog ??= JSON.parse(Fs.readFileSync(Path.join(__dirname, '..', 'devices', 'devices.json'), 'utf8'));
    return catalog;
}
function runsOsVersion(item, version) {
    if (!Number.isFinite(version))
        return true;
    if (item.minOsVersion !== undefined && version < item.minOsVersion)
        return false;
    if (item.maxOsVersion !== undefined && version > item.maxOsVersion)
        return false;
    return true;
}
function findDevices(query) {
    const version = query.operatingSystemVersion;
    return getDeviceCatalog().devices.filter(device => {
        if (device.operatingSystem !== query.operatingSystem)
            return false;
        if (query.architecture && device.architecture !== query.architecture)
            return false;
        if (!runsOsVersion(device, version))
            return false;
        return device.configurations.some(x => runsOsVersion(x, version));
    });
}
/**
 * Picks a device for the session's operating system and architecture, more common devices more often.
 * Without a device for the exact operating system version, any version of it will do.
 */
function pickDevice(query, random = Math.random) {
    let devices = findDevices(query);
    if (!devices.length)
        devices = findDevices({ ...query, operatingSystemVersion: undefined });
    if (!devices.length)
        return undefined;
    return pickWeighted(devices, device => device.weight, random);
}
function pickWeighted(items, weightOf, random) {
    const total = items.reduce((sum, item) => sum + weightOf(item), 0);
    let point = random() * total;
    for (const item of items) {
        point -= weightOf(item);
        if (point < 0)
            return item;
    }
    return items[items.length - 1];
}
/**
 * Picks one product the device comes in, and its cores, memory, disk and screen. Every value comes from
 * that product's lists, weighted by how common the value is among Chrome users of the operating system.
 */
function pickHardware(device, operatingSystemVersion, random = Math.random) {
    const { screens, weights: weightsByOs } = getDeviceCatalog();
    let configurations = device.configurations.filter(x => runsOsVersion(x, operatingSystemVersion));
    if (!configurations.length)
        configurations = device.configurations;
    const screenWeight = (id) => screens[id]?.weight ?? 0;
    // a product is as common as its screens
    const configuration = pickWeighted(configurations, x => x.screens.reduce((sum, id) => sum + screenWeight(id), 0), random);
    const weights = weightsByOs[device.operatingSystem];
    const screenId = pickWeighted(configuration.screens, screenWeight, random);
    return {
        configuration: configuration.name,
        hardwareConcurrency: pickWeighted(configuration.hardwareConcurrency, x => weights.hardwareConcurrency[x] ?? 0.1, random),
        memoryGb: pickWeighted(configuration.memoryGb, x => weights.memoryGb[x] ?? 0.1, random),
        storageTib: pickWeighted(configuration.storageTib, () => 1, random),
        screenId,
        screen: screens[screenId],
    };
}
/**
 * Whether a device could have these cores and memory (the values a restored user profile holds).
 */
function hasConfiguration(device, hardwareConcurrency, deviceMemory, chromeMajor) {
    return device.configurations.some((x) => x.hardwareConcurrency.includes(hardwareConcurrency) &&
        x.memoryGb.some(memory => reportedDeviceMemory(memory, chromeMajor) === deviceMemory));
}
/**
 * The navigator.deviceMemory and Device-Memory value of a machine with this much memory.
 *
 * Desktop Chrome reported at most 8 through Chrome 146. Chrome 147 reports 2, 4, 8, 16 and 32 ("Update
 * Device Memory API limits", https://groups.google.com/a/chromium.org/g/blink-dev/c/vXtAmrVZeDk). Chrome
 * 158 measured: 16 on a 16 GB machine. The catalog only has sizes that are powers of 2.
 */
function reportedDeviceMemory(memoryGb, chromeMajor) {
    const steps = !chromeMajor || chromeMajor >= 147 ? [2, 4, 8, 16, 32] : [0.25, 0.5, 1, 2, 4, 8];
    let reported = steps[0];
    for (const step of steps)
        if (memoryGb >= step)
            reported = step;
    return reported;
}
/**
 * performance.memory.jsHeapSizeLimit of Chrome on a machine with this much memory, as the fork's real
 * Chrome profiles report it (Stag-Org/browser-profile-data, browser-dom-environment): 8 GB machines
 * 2190000000 on Chrome 130 to 132, 2330000000 on 133 to 143 and 3760000000 on 158; 16 GB machines
 * 3760000000 on 130 to 158. Chrome 144 to 157 weren't measured. 4 GB and less keep Hero's earlier values.
 */
function jsHeapSizeLimit(memoryGb, chromeMajor) {
    const major = chromeMajor || Infinity;
    if (memoryGb >= 16)
        return 3_760_000_000;
    if (memoryGb >= 8) {
        if (major <= 132)
            return 2_190_000_000;
        if (major <= 143)
            return 2_330_000_000;
        return 3_760_000_000;
    }
    if (memoryGb >= 4)
        return 2_172_649_472;
    return 1_620_000_000;
}
function getDevice(id) {
    return getDeviceCatalog().devices.find(device => device.id === id);
}
/**
 * Copies a device's GPU into a device profile. The values themselves are stored (not only the id), so
 * that a saved user profile keeps reporting the same GPU after the catalog changes.
 */
function applyDevice(deviceProfile, device) {
    const capture = getDeviceCatalog().captures[device.gpu.capture];
    if (!capture)
        throw new Error(`Device ${device.id} names a capture that doesn't exist`);
    deviceProfile.deviceId = device.id;
    deviceProfile.webGlParameters = {
        ...capture.webGl.parameters,
        ...device.gpu.parameters,
        [exports.UNMASKED_VENDOR_WEBGL]: device.gpu.vendor,
        [exports.UNMASKED_RENDERER_WEBGL]: device.gpu.renderer,
    };
    deviceProfile.webGlExtensions = [...capture.webGl.extensions];
    if (capture.webGl2?.extensions)
        deviceProfile.webGl2Extensions = [...capture.webGl2.extensions];
    if (capture.webGl2?.parameters)
        deviceProfile.webGl2Parameters = { ...capture.webGl2.parameters };
    deviceProfile.webGlShaderPrecisionFormats = { ...capture.webGl.shaderPrecisionFormats };
}
/**
 * The single pair every session reported before the device catalog. A user profile saved back then
 * still holds it.
 */
function isLegacyDefaultGpu(parameters) {
    if (!parameters)
        return false;
    const keys = Object.keys(parameters);
    return (keys.length === 2 &&
        parameters[exports.UNMASKED_VENDOR_WEBGL] === 'Intel Inc.' &&
        parameters[exports.UNMASKED_RENDERER_WEBGL] === 'Intel Iris OpenGL Engine');
}
//# sourceMappingURL=Devices.js.map