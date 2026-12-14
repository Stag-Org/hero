"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = configureDeviceProfile;
const utils_1 = require("@stag-org/commons/lib/utils");
const crypto_1 = require("crypto");
const Devices_1 = require("../Devices");
function configureDeviceProfile(deviceProfile, session) {
    deviceProfile.deviceMemory ??= (0, utils_1.pickRandom)([2, 4, 8]);
    deviceProfile.rtt ??= (0, utils_1.pickRandom)([25, 50, 100]);
    deviceProfile.hardwareConcurrency ??= (0, utils_1.pickRandom)([4, 8, 10, 12, 16, 24]);
    deviceProfile.videoDevice ??= {
        deviceId: (0, crypto_1.randomBytes)(32).toString('hex'),
        groupId: (0, crypto_1.randomBytes)(32).toString('hex'),
    };
    // values observed in real chrome instances
    deviceProfile.maxHeapSize = 4294705152;
    if (deviceProfile.deviceMemory === 4) {
        deviceProfile.maxHeapSize = 2172649472;
    }
    else if (deviceProfile.deviceMemory === 2) {
        deviceProfile.maxHeapSize = 1620000000;
    }
    deviceProfile.deviceStorageTib ??= (0, utils_1.pickRandom)([0.5, 1, 2, 4, 8, 16]);
    if (session)
        configureGpu(deviceProfile, session);
}
/**
 * Gives the session the GPU of a real device that fits its operating system and architecture. GPU
 * values the caller set (or a restored user profile holds) are kept.
 */
function configureGpu(deviceProfile, session) {
    const isLegacy = (0, Devices_1.isLegacyDefaultGpu)(deviceProfile.webGlParameters);
    if (deviceProfile.webGlParameters && !isLegacy)
        return;
    const { userAgentOption, architecture, logger } = session;
    const chosen = deviceProfile.deviceId ? (0, Devices_1.getDevice)(deviceProfile.deviceId) : undefined;
    if (deviceProfile.deviceId && !chosen) {
        logger?.warn('DeviceProfile.unknownDeviceId', { deviceId: deviceProfile.deviceId });
    }
    const device = chosen ??
        (0, Devices_1.pickDevice)({
            operatingSystem: userAgentOption?.operatingSystemCleanName,
            operatingSystemVersion: Number(userAgentOption?.operatingSystemVersion?.major),
            architecture,
        });
    if (!device) {
        // the host's GPU shows through. Better than one that can't exist on this operating system.
        logger?.warn('DeviceProfile.noDeviceForOperatingSystem', {
            operatingSystem: userAgentOption?.operatingSystemCleanName,
            architecture,
        });
        if (isLegacy)
            delete deviceProfile.webGlParameters;
        return;
    }
    (0, Devices_1.applyDevice)(deviceProfile, device);
    if (isLegacy) {
        // a user profile saved before the device catalog: it gets a real device once, and keeps it
        logger?.info('DeviceProfile.replacedLegacyGpu', { deviceId: device.id });
    }
}
//# sourceMappingURL=configureDeviceProfile.js.map