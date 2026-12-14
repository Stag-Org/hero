"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chromePackageScopes = void 0;
exports.toBrowserId = toBrowserId;
exports.requireChromePackage = requireChromePackage;
// Chrome packages are published as @stag-org/chrome-N-0 (Stag-Org/chrome-versions). Ulixee's
// @ulixee/chrome-N-0 packages (up to Chrome 144) are still accepted for older versions.
exports.chromePackageScopes = ['@stag-org', '@ulixee'];
function toBrowserId(packageNameOrId) {
    return packageNameOrId?.replace(/^@(stag-org|ulixee)\//, '');
}
/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0", trying
 * @stag-org/ before @ulixee/. Returns null when neither is installed.
 */
function requireChromePackage(browserId) {
    const id = toBrowserId(browserId);
    for (const scope of exports.chromePackageScopes) {
        try {
            // eslint-disable-next-line global-require,import/no-dynamic-require
            const ChromeVersion = require(`${scope}/${id}`);
            return ChromeVersion.default ?? ChromeVersion;
        }
        catch {
            // try the next scope
        }
    }
    return null;
}
//# sourceMappingURL=chromePackages.js.map