"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.chromePackageScope = void 0;
const dirUtils_1 = require("@stag-org/chrome-app/lib/dirUtils");
const env_1 = __importDefault(require("../env"));
// Chrome packages are @stag-org/chrome-N-0, published from Stag-Org/chrome-versions
exports.chromePackageScope = '@stag-org';
class ChromeEngine {
    constructor(source) {
        this.source = source;
        this.name = 'chrome';
        this.launchArguments = [];
        this.doesBrowserAnimateScrolling = false;
        this.doesBrowserAnimateScrolling = false;
        this.isInstalled = source.isInstalled;
        this.fullVersion = source.fullVersion;
        this.executablePath = source.executablePath;
        this.executablePathEnvVar = source.executablePathEnvVar;
        if (source.launchArgs)
            this.launchArguments = [...source.launchArgs];
    }
    async verifyLaunchable() {
        if (!(await (0, dirUtils_1.existsAsync)(this.executablePath))) {
            let remedyMessage = `No executable exists at "${this.executablePath}"`;
            const isCustomInstall = this.executablePathEnvVar && process.env[this.executablePathEnvVar];
            if (!isCustomInstall) {
                remedyMessage = `Please re-install the browser engine:
-------------------------------------------------
-------------- PNPM ADD -------------------------
-------------------------------------------------

 pnpm add @stag-org/chrome-${this.fullVersion.split('.').slice(0, 2).join('-')}

-------------------------------------------------
`;
            }
            throw new Error(`Failed to launch ${this.name} ${this.fullVersion}:

${remedyMessage}`);
        }
        // exists, validate that host requirements exist
        await this.source.validateHostRequirements();
    }
    /**
     * The package name for a browser id such as "chrome-159-0" (or "@stag-org/chrome-159-0").
     */
    static resolvePackageName(browserId) {
        return `${exports.chromePackageScope}/${browserId?.replace(/^@stag-org\//, '')}`;
    }
    static fromPackageName(npmPackage) {
        const Chrome = require(resolveFromHereOrApp(npmPackage));
        const engine = new Chrome();
        return new ChromeEngine(engine);
    }
    static default() {
        const Chrome = require(this.defaultPackageName);
        const engine = new Chrome();
        return new ChromeEngine(engine);
    }
}
ChromeEngine.defaultPackageName = ChromeEngine.resolvePackageName(env_1.default.defaultChromeId);
exports.default = ChromeEngine;
// A Chrome version other than the default is a dependency of the app, which an isolated install (pnpm) does not
// make visible from this package (#59)
function resolveFromHereOrApp(packageName) {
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
//# sourceMappingURL=ChromeEngine.js.map