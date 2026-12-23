"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chromePackageScope = void 0;
exports.toBrowserId = toBrowserId;
exports.resolveChromePackage = resolveChromePackage;
exports.requireChromePackage = requireChromePackage;
// Chrome packages are @stag-org/chrome-N-0, published from Stag-Org/chrome-versions
exports.chromePackageScope = '@stag-org';
function toBrowserId(packageNameOrId) {
    return packageNameOrId?.replace(/^@stag-org\//, '');
}
/**
 * Resolves a Chrome package from this package, then from the app (#59). The emulator declares the default Chrome;
 * another version is a dependency of the app, which an isolated install (pnpm) does not make visible from here.
 */
function resolveChromePackage(packageName) {
    try {
        return require.resolve(packageName);
    }
    catch (error) {
        if (error.code !== 'MODULE_NOT_FOUND')
            throw error;
        const appDirs = [require.main?.path, process.cwd()].filter(Boolean);
        try {
            return require.resolve(packageName, { paths: appDirs });
        }
        catch {
            throw error;
        }
    }
}
/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0". Returns null when it isn't
 * installed.
 */
function requireChromePackage(browserId) {
    try {
        // eslint-disable-next-line global-require,import/no-dynamic-require
        const ChromeVersion = require(resolveChromePackage(`${exports.chromePackageScope}/${toBrowserId(browserId)}`));
        return ChromeVersion.default ?? ChromeVersion;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=chromePackages.js.map