"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chromePackageScope = void 0;
exports.toBrowserId = toBrowserId;
exports.requireChromePackage = requireChromePackage;
// Chrome packages are @stag-org/chrome-N-0, published from Stag-Org/chrome-versions
exports.chromePackageScope = '@stag-org';
function toBrowserId(packageNameOrId) {
    return packageNameOrId?.replace(/^@stag-org\//, '');
}
/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0". Returns null when it isn't
 * installed.
 */
function requireChromePackage(browserId) {
    try {
        // eslint-disable-next-line global-require,import/no-dynamic-require
        const ChromeVersion = require(`${exports.chromePackageScope}/${toBrowserId(browserId)}`);
        return ChromeVersion.default ?? ChromeVersion;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=chromePackages.js.map