"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertResolvedProfile = assertResolvedProfile;
function assertResolvedProfile(profile) {
    if (!profile.userAgentOption ||
        !profile.browserEngine ||
        !profile.deviceProfile ||
        !profile.options) {
        throw new Error('DefaultBrowserEmulator needs an emulation profile with a userAgentOption, browserEngine, deviceProfile and options');
    }
}
//# sourceMappingURL=IResolvedEmulationProfile.js.map