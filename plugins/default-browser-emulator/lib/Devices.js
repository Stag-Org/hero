"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNMASKED_RENDERER_WEBGL = exports.UNMASKED_VENDOR_WEBGL = void 0;
exports.getDeviceCatalog = getDeviceCatalog;
exports.findDevices = findDevices;
exports.pickDevice = pickDevice;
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
function findDevices(query) {
    const version = query.operatingSystemVersion;
    return getDeviceCatalog().devices.filter(device => {
        if (device.operatingSystem !== query.operatingSystem)
            return false;
        if (query.architecture && device.architecture !== query.architecture)
            return false;
        if (Number.isFinite(version)) {
            if (device.minOsVersion !== undefined && version < device.minOsVersion)
                return false;
            if (device.maxOsVersion !== undefined && version > device.maxOsVersion)
                return false;
        }
        return true;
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
    const total = devices.reduce((sum, device) => sum + device.weight, 0);
    let point = random() * total;
    for (const device of devices) {
        point -= device.weight;
        if (point < 0)
            return device;
    }
    return devices[devices.length - 1];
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