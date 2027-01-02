"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = setGeolocation;
const utils_1 = require("@stag-org/commons/lib/utils");
/**
 * Emulates the session's geolocation. A position the caller chose also grants the geolocation
 * permission; one taken from the session's IP address does not (`grantPermission: false`), so a page
 * sees the permission prompt state a real browser has.
 */
function setGeolocation(emulationProfile, pageOrFrame, options = {}) {
    const location = emulationProfile.geolocation;
    if (!location)
        return;
    (0, utils_1.assert)(Math.abs(location.latitude) <= 90, 'Latitude must be in a range from -90 to 90');
    (0, utils_1.assert)(Math.abs(location.longitude) <= 180, 'Longitude must be in a range from -180 to 180');
    if (location.accuracy == null)
        location.accuracy = 50 - Math.floor(Math.random() * 10);
    (0, utils_1.assert)(location.accuracy >= 0, 'Accuracy must be a number greater than or equal to 0');
    const browserContext = 'browserContext' in pageOrFrame ? pageOrFrame.browserContext : pageOrFrame.page?.browserContext;
    return Promise.all([
        pageOrFrame.devtoolsSession.send('Emulation.setGeolocationOverride', {
            ...location,
        }),
        options.grantPermission === false || !browserContext
            ? null
            : browserContext.browser.devtoolsSession.send('Browser.grantPermissions', {
                permissions: ['geolocation'],
                browserContextId: browserContext.id,
            }),
    ]);
}
//# sourceMappingURL=setGeolocation.js.map