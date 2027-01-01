"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = setNativeDeviceOverrides;
exports.canDevtoolsOverrideNetworkState = canDevtoolsOverrideNetworkState;
async function setNativeDeviceOverrides(devtools, overrides) {
    const promises = [];
    if (overrides.hardwareConcurrency) {
        promises.push(devtools
            .send('Emulation.setHardwareConcurrencyOverride', {
            hardwareConcurrency: overrides.hardwareConcurrency,
        })
            .catch(error => error));
    }
    if (overrides.rtt !== undefined && overrides.rtt !== null) {
        promises.push(devtools
            .send('Network.overrideNetworkState', {
            offline: false,
            latency: overrides.rtt,
            // -1 leaves throughput unlimited: downlink reports Chrome's cap (10 Mbps) like a fast connection
            downloadThroughput: -1,
            uploadThroughput: -1,
        })
            .catch(error => error));
    }
    await Promise.all(promises);
}
function canDevtoolsOverrideNetworkState(emulationProfile) {
    const major = Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10);
    return !Number.isFinite(major) || major >= 142;
}
//# sourceMappingURL=setNativeDeviceOverrides.js.map