"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = configureDeviceProfile;
exports.dropDeviceOfOtherSystem = dropDeviceOfOtherSystem;
const utils_1 = require("@stag-org/commons/lib/utils");
const crypto_1 = require("crypto");
const util_1 = require("util");
const Devices_1 = require("../Devices");
/**
 * Fills in the device a session reports: GPU, cores, memory, heap limit and disk all come from one
 * product of the device catalog (devices/devices.json). Values the caller set, or a restored user profile
 * holds, are kept.
 *
 * Returns the hardware picked for the session (with the screen its viewport should use), or undefined
 * when no catalog device fits the session.
 */
function configureDeviceProfile(deviceProfile, session) {
    // Chrome reports navigator.connection.rtt in steps of 50 ms (it rounds its estimate, after a per-host noise of up
    // to 10%), and sets it natively from this value (#46), so 25 would show as 0 or 50 and disagree with the RTT header
    deviceProfile.rtt ??= (0, utils_1.pickRandom)([50, 100]);
    deviceProfile.rtt = Math.max(50, Math.round(deviceProfile.rtt / 50) * 50);
    deviceProfile.videoDevice ??= {
        deviceId: (0, crypto_1.randomBytes)(32).toString('hex'),
        groupId: (0, crypto_1.randomBytes)(32).toString('hex'),
    };
    const chromeMajor = Number(session?.userAgentOption?.browserVersion?.major) || undefined;
    const isLegacy = !deviceProfile.deviceId && (0, Devices_1.isLegacyDefaultGpu)(deviceProfile.webGlParameters);
    if (isLegacy) {
        // A user profile saved before the device catalog: its GPU doesn't exist on most operating systems,
        // and its cores and memory were drawn one by one. It gets a device once, and keeps it.
        for (const key of [
            'webGlParameters',
            'hardwareConcurrency',
            'deviceMemory',
            'maxHeapSize',
            'deviceStorageTib',
        ]) {
            delete deviceProfile[key];
        }
    }
    const device = session ? chooseDevice(deviceProfile, session) : undefined;
    if (!device || !session) {
        if (session) {
            // the host's GPU shows through. Better than one that can't exist on this operating system.
            session.logger?.warn('DeviceProfile.noDeviceForOperatingSystem', {
                operatingSystem: session.userAgentOption?.operatingSystemCleanName,
                architecture: session.architecture,
            });
        }
        configureWithoutDevice(deviceProfile, chromeMajor);
        return undefined;
    }
    // GPU values the caller set (or a restored user profile holds) are kept
    if (!deviceProfile.webGlParameters)
        (0, Devices_1.applyDevice)(deviceProfile, device);
    deviceProfile.deviceId ??= device.id;
    const hardware = (0, Devices_1.pickHardware)(device, Number(session.userAgentOption?.operatingSystemVersion?.major), session.random);
    deviceProfile.hardwareConcurrency ??= hardware.hardwareConcurrency;
    const memoryGb = deviceProfile.deviceMemory ?? hardware.memoryGb;
    deviceProfile.deviceMemory ??= (0, Devices_1.reportedDeviceMemory)(hardware.memoryGb, chromeMajor);
    deviceProfile.maxHeapSize ??= (0, Devices_1.jsHeapSizeLimit)(memoryGb, chromeMajor);
    deviceProfile.deviceStorageTib ??= hardware.storageTib;
    if (isLegacy) {
        session.logger?.info('DeviceProfile.replacedLegacyDevice', { deviceId: device.id });
    }
    return hardware;
}
/**
 * A session can restore a user profile with a user agent of another operating system. The saved device (with its GPU
 * values and screen) doesn't exist there, so the session picks a new one. A `deviceId` alone is the caller's choice.
 */
function dropDeviceOfOtherSystem(emulationProfile) {
    const { deviceProfile, userAgentOption } = emulationProfile;
    if (!deviceProfile?.deviceId || !deviceProfile.webGlParameters)
        return;
    const device = (0, Devices_1.getDevice)(deviceProfile.deviceId);
    if (!device || device.operatingSystem === userAgentOption?.operatingSystemCleanName)
        return;
    const { rtt, videoDevice, viewport } = deviceProfile;
    // a copy: the caller can use the profile for other sessions
    emulationProfile.deviceProfile = { rtt, videoDevice };
    if ((0, util_1.isDeepStrictEqual)(emulationProfile.viewport, viewport))
        emulationProfile.viewport = undefined;
    emulationProfile.logger?.info('DeviceProfile.replacedDeviceOfOtherSystem', {
        deviceId: deviceProfile.deviceId,
        operatingSystem: userAgentOption?.operatingSystemCleanName,
    });
}
function chooseDevice(deviceProfile, session) {
    const { userAgentOption, architecture, logger } = session;
    if (deviceProfile.deviceId) {
        const chosen = (0, Devices_1.getDevice)(deviceProfile.deviceId);
        if (chosen)
            return chosen;
        logger?.warn('DeviceProfile.unknownDeviceId', { deviceId: deviceProfile.deviceId });
        delete deviceProfile.deviceId;
    }
    return (0, Devices_1.pickDevice)({
        operatingSystem: userAgentOption?.operatingSystemCleanName,
        operatingSystemVersion: Number(userAgentOption?.operatingSystemVersion?.major),
        architecture,
    }, session.random);
}
/**
 * No catalog device fits (eg, a Linux user agent): pairs of cores and memory that real machines have.
 */
function configureWithoutDevice(deviceProfile, chromeMajor) {
    const [cores, memoryGb] = (0, utils_1.pickRandom)([
        [4, 8],
        [8, 8],
        [8, 16],
        [12, 16],
        [16, 16],
        [16, 32],
    ]);
    deviceProfile.hardwareConcurrency ??= cores;
    const memory = deviceProfile.deviceMemory ?? memoryGb;
    deviceProfile.deviceMemory ??= (0, Devices_1.reportedDeviceMemory)(memoryGb, chromeMajor);
    deviceProfile.maxHeapSize ??= (0, Devices_1.jsHeapSizeLimit)(memory, chromeMajor);
    deviceProfile.deviceStorageTib ??= (0, utils_1.pickRandom)([0.5, 1]);
}
//# sourceMappingURL=configureDeviceProfile.js.map