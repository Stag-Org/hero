"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNMASKED_RENDERER_WEBGL = exports.UNMASKED_VENDOR_WEBGL = void 0;
exports.getDeviceCatalog = getDeviceCatalog;
exports.findDevices = findDevices;
exports.pickDevice = pickDevice;
exports.pickHardware = pickHardware;
exports.hasConfiguration = hasConfiguration;
exports.reportedDeviceMemory = reportedDeviceMemory;
exports.jsHeapSizeLimit = jsHeapSizeLimit;
exports.memorySizeBuckets = memorySizeBuckets;
exports.roundMemorySize = roundMemorySize;
exports.needsHeapSizeLimitPatch = needsHeapSizeLimitPatch;
exports.getDevice = getDevice;
exports.applyDevice = applyDevice;
exports.isLegacyDefaultGpu = isLegacyDefaultGpu;
const Fs = __importStar(require("fs"));
const Os = __importStar(require("os"));
const Path = __importStar(require("path"));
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
    if (version === undefined || !Number.isFinite(version))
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
let heapSizeBuckets;
/**
 * The values Chrome rounds performance.memory and console.memory to when it doesn't report them precisely:
 * QuantizeMemorySize in third_party/blink/renderer/core/timing/memory_info.cc (100 buckets from 10 MB to about
 * 4 GB, 3 significant digits, computed in float). console.memory is always rounded; performance.memory is precise
 * in a process locked to one site (every process of desktop Chrome), except within 50 ms of a rounded read.
 */
function memorySizeBuckets() {
    if (heapSizeBuckets)
        return heapSizeBuckets;
    const float = Math.fround;
    const list = [];
    let next = float(10_000_000);
    const scaling = float(Math.exp(Math.log(float(4_000_000_000) / next) / 100));
    let nextPowerOfTen = Math.round(10 ** (Math.floor(Math.log10(next)) + 1));
    let granularity = nextPowerOfTen / 1000;
    for (let i = 0; i < 100; i += 1) {
        const current = Math.trunc(next);
        list.push(current - (current % granularity));
        next = float(next * scaling);
        if (next >= nextPowerOfTen) {
            nextPowerOfTen *= 10;
            granularity *= 10;
        }
    }
    heapSizeBuckets = list;
    return list;
}
/** A memory size as Chrome reports it when it rounds (sizes above the last bucket get the last bucket). */
function roundMemorySize(size) {
    const buckets = memorySizeBuckets();
    return buckets.find(bucket => size <= bucket) ?? buckets[buckets.length - 1];
}
/**
 * Whether a session must patch MemoryInfo.prototype.jsHeapSizeLimit: only when the limit Chrome reports on this machine
 * differs from the emulated device's. The patch needs a MemoryInfo object, and making one fills Chrome's per-thread
 * heap size cache at document start (#72): a page that reads performance.memory in the next 50 ms then gets rounded
 * values where Chrome reports precise ones.
 *
 * On macOS and Windows the limit follows the machine's memory (the same table as for devices). Chrome on Linux reports
 * V8's own limit (4395630592 on a 16 GB machine) where every macOS and Windows Chrome 158 reference reports 3760000000,
 * so a Linux machine always patches (#270). The references cover machines up to 32 GB, and a 48 GB Mac reports V8's
 * limit too, so a larger machine always patches as well (#304). Windows always patches: the 16 GB GitHub Windows
 * runner's Chrome 158 reports V8's limit, where the Windows references report the table's, so the table can't tell
 * what a Windows machine reports.
 */
function needsHeapSizeLimitPatch(maxHeapSize, chromeMajor, hostMemoryBytes = Os.totalmem(), hostPlatform = Os.platform()) {
    if (!maxHeapSize)
        return false;
    if (hostPlatform === 'linux' || hostPlatform === 'win32')
        return true;
    const hostMemoryGb = Math.round(hostMemoryBytes / 2 ** 30);
    if (hostMemoryGb > 32)
        return true;
    const hostLimit = jsHeapSizeLimit(hostMemoryGb, chromeMajor);
    return roundMemorySize(hostLimit) !== roundMemorySize(maxHeapSize);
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