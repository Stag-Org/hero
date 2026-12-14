"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chromePackageScopes = void 0;
const chrome_app_1 = require("@stag-org/chrome-app");
const dirUtils_1 = require("@stag-org/chrome-app/lib/dirUtils");
const env_1 = require("../env");
// Chrome packages are published as @stag-org/chrome-N-0 (Stag-Org/chrome-versions). Ulixee's
// @ulixee/chrome-N-0 packages (up to Chrome 144) are still accepted for older versions.
exports.chromePackageScopes = ['@stag-org', '@ulixee'];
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
-------------- NPM INSTALL ----------------------
-------------------------------------------------

 npm install @stag-org/chrome-${this.fullVersion.split('.').slice(0, 2).join('-')}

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
     * Returns the installed package name for a browser id such as "chrome-159-0", trying
     * @stag-org/ before @ulixee/. Returns the @stag-org/ name when neither is installed.
     */
    static resolvePackageName(browserId) {
        const id = browserId?.replace(/^@(stag-org|ulixee)\//, '');
        for (const scope of exports.chromePackageScopes) {
            try {
                require.resolve(`${scope}/${id}`);
                return `${scope}/${id}`;
            }
            catch {
                // try the next scope
            }
        }
        return `${exports.chromePackageScopes[0]}/${id}`;
    }
    /**
     * True for a Chrome package instance (a ChromeApp). Checks the shape rather than instanceof,
     * because @ulixee/chrome-N-0 packages extend @ulixee/chrome-app, not @stag-org/chrome-app.
     */
    static isChromeApp(engine) {
        if (!engine || engine instanceof ChromeEngine)
            return false;
        if (engine instanceof chrome_app_1.default)
            return true;
        return (typeof engine.osPlatformName === 'string' &&
            typeof engine.executablePath === 'string' &&
            typeof engine.validateHostRequirements === 'function');
    }
    static fromPackageName(npmPackage) {
        // eslint-disable-next-line import/no-dynamic-require
        const Chrome = require(npmPackage);
        const engine = new Chrome();
        return new ChromeEngine(engine);
    }
    static default() {
        // eslint-disable-next-line import/no-dynamic-require
        const Chrome = require(this.defaultPackageName);
        const engine = new Chrome();
        return new ChromeEngine(engine);
    }
}
ChromeEngine.defaultPackageName = ChromeEngine.resolvePackageName(env_1.default.defaultChromeId);
exports.default = ChromeEngine;
//# sourceMappingURL=ChromeEngine.js.map