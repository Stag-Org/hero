"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const ua_parser_js_1 = require("ua-parser-js");
const utils_1 = require("@stag-org/commons/lib/utils");
const real_user_agents_1 = __importDefault(require("@stag-org/real-user-agents"));
const UserAgent_1 = __importDefault(require("@stag-org/real-user-agents/lib/UserAgent"));
const findUaClientHintsPlatformVersion_1 = __importDefault(require("@stag-org/real-user-agents/lib/findUaClientHintsPlatformVersion"));
const BrowserData_1 = require("./BrowserData");
class UserAgentOptions {
    get installedOptions() {
        if (!this.installedUserAgentOptions) {
            const enginesByNameVersion = new Set();
            for (const engine of this.browserEngineOptions.installedOptions) {
                enginesByNameVersion.add(engine.id);
            }
            this.installedUserAgentOptions = [];
            for (const userAgent of real_user_agents_1.default.all()) {
                if (!enginesByNameVersion.has(userAgent.browserId))
                    continue;
                // BrowserData needs data of the same operating system (it picks the closest version)
                const osVersions = this.dataLoader.getBrowserOperatingSystemVersions(userAgent.browserId, cleanName(userAgent.operatingSystemName));
                if (osVersions?.length)
                    this.installedUserAgentOptions.push(userAgent);
            }
        }
        return this.installedUserAgentOptions;
    }
    constructor(dataLoader, browserEngineOptions) {
        this.dataLoader = dataLoader;
        this.browserEngineOptions = browserEngineOptions;
        const defaultBrowserEngine = browserEngineOptions.default;
        this.defaultBrowserUserAgentOptions = this.installedOptions.filter(x => x.browserId === defaultBrowserEngine?.id);
    }
    getDefaultAgentOption() {
        return UserAgentOptions.random(this.defaultBrowserUserAgentOptions);
    }
    hasDataSupport(userAgentOption) {
        const browserId = (0, BrowserData_1.createBrowserId)(userAgentOption);
        const osId = (0, BrowserData_1.createOsId)(userAgentOption);
        return this.dataLoader.isInstalledBrowserAndOs(browserId, osId);
    }
    findClosestInstalledToUserAgentString(userAgentString) {
        // otherwise parse the agent
        let userAgent = UserAgentOptions.parse(userAgentString);
        const browserId = (0, BrowserData_1.createBrowserId)(userAgent);
        const osId = (0, BrowserData_1.createOsId)(userAgent);
        if (!this.dataLoader.isInstalledBrowserAndOs(browserId, osId) ||
            !this.browserEngineOptions.installedOptions.some(x => x.id === browserId)) {
            userAgent = this.findClosestInstalled(userAgent);
            userAgent.string = userAgentString;
        }
        else {
            this.fillReducedVersion(userAgent);
        }
        if (!UserAgentOptions.canTrustOsVersionForAgentString(userAgent)) {
            UserAgentOptions.replaceOperatingSystem(userAgent, this.installedOptions);
        }
        return userAgent;
    }
    findClosestInstalled(userAgent) {
        const id = (0, BrowserData_1.createBrowserId)(userAgent);
        let filteredOptions = this.installedOptions.filter(x => x.browserId === id);
        // if none on this version, go to default
        if (!filteredOptions.length)
            filteredOptions = this.defaultBrowserUserAgentOptions;
        const withOs = filteredOptions.filter(x => cleanName(x.operatingSystemName) === userAgent.operatingSystemCleanName);
        if (!withOs.length)
            return UserAgentOptions.random(filteredOptions);
        const isMac = userAgent.operatingSystemCleanName === 'mac-os';
        const compareTo = (x, version) => compareOsVersions(x.operatingSystemVersion, version, isMac);
        const equalOrNewer = withOs.filter(x => compareTo(x, userAgent.operatingSystemVersion) >= 0);
        // a frozen operating system version stands for any newer one
        if (equalOrNewer.length && !UserAgentOptions.canTrustOsVersionForAgentString(userAgent)) {
            return UserAgentOptions.random(equalOrNewer);
        }
        // the oldest of the newer versions, or the newest of the older ones
        const closest = equalOrNewer.length
            ? equalOrNewer.reduce((a, b) => (compareTo(b, a.operatingSystemVersion) < 0 ? b : a))
            : withOs.reduce((a, b) => (compareTo(b, a.operatingSystemVersion) > 0 ? b : a));
        return UserAgentOptions.random([closest]);
    }
    findWithSelector(selectors) {
        const filteredOptions = this.installedOptions.filter(selectors.isMatch);
        if (!filteredOptions.length)
            return null;
        const userAgent = (0, utils_1.pickRandom)(filteredOptions);
        return UserAgentOptions.convertToUserAgentOption(userAgent, selectors.matchingPatches(userAgent));
    }
    /**
     * Chrome's user agent strings end in N.0.0.0. Its client hints still have the full version, so take a real one.
     */
    fillReducedVersion(userAgent) {
        const { browserVersion, operatingSystemCleanName } = userAgent;
        const hasBuild = !!browserVersion.build && browserVersion.build !== '0';
        if (hasBuild && browserVersion.patch !== undefined)
            return;
        const id = (0, BrowserData_1.createBrowserId)(userAgent);
        const agents = this.installedOptions.filter(x => x.browserId === id);
        const agent = agents.find(x => cleanName(x.operatingSystemName) === operatingSystemCleanName) ?? agents[0];
        if (!agent)
            return;
        const { build, patch } = UserAgentOptions.convertToUserAgentOption(agent).browserVersion;
        userAgent.browserVersion = { ...browserVersion, build, patch };
    }
    // a copy each time: callers adjust the versions for their session
    static parse(userAgentString) {
        this.parsedCached[userAgentString] ??= this.parseUncached(userAgentString);
        const parsed = this.parsedCached[userAgentString];
        return {
            ...parsed,
            browserVersion: { ...parsed.browserVersion },
            operatingSystemVersion: { ...parsed.operatingSystemVersion },
        };
    }
    static parseUncached(userAgentString) {
        const uaParser = new ua_parser_js_1.UAParser(userAgentString);
        const uaBrowser = uaParser.getBrowser();
        const uaOs = uaParser.getOS();
        const [browserVersionMajor, browserVersionMinor, browserVersionBuild, browserVersionPatch] = uaBrowser.version?.split('.') ?? [];
        const browserName = cleanName(uaBrowser.name || '');
        let [osVersionMajor, osVersionMinor, osVersionPatch] = uaOs.version?.split('.') ?? [];
        const operatingSystemCleanName = cleanName(uaOs.name || '');
        if (operatingSystemCleanName === 'mac-os' &&
            osVersionMajor === '10' &&
            osVersionMinor === '16') {
            osVersionMajor = '11';
            osVersionMinor = undefined;
        }
        const ua = {
            browserName,
            browserVersion: {
                major: browserVersionMajor ?? '1',
                minor: browserVersionMinor ?? '0',
                build: browserVersionBuild,
                patch: browserVersionPatch,
            },
            operatingSystemCleanName,
            operatingSystemVersion: {
                major: osVersionMajor,
                minor: osVersionMinor,
                patch: osVersionPatch,
            },
            // replaced below for Chrome; empty when the UA string has no OS version
            uaClientHintsPlatformVersion: uaOs.version ?? '',
            string: userAgentString,
        };
        if (browserName.toLowerCase() === 'chrome' && Number(browserVersionMajor) > 89) {
            const platformVersions = (0, findUaClientHintsPlatformVersion_1.default)((0, BrowserData_1.createOsId)(ua));
            if (platformVersions.length) {
                ua.uaClientHintsPlatformVersion = (0, utils_1.pickRandom)(platformVersions);
            }
        }
        return ua;
    }
    static random(dataUserAgentOptions) {
        const dataUserAgentOption = (0, utils_1.pickRandom)(dataUserAgentOptions);
        return this.convertToUserAgentOption(dataUserAgentOption);
    }
    static convertToUserAgentOption(agent, stablePatchVersions = agent.stablePatchVersions) {
        let patch = agent.browserBaseVersion[3];
        const [major, minor, build] = agent.browserBaseVersion.map(String);
        if (stablePatchVersions.length) {
            patch = (0, utils_1.pickRandom)(stablePatchVersions);
        }
        const uaClientHintsPlatformVersion = this.pickPlatformVersion(agent);
        const userAgent = {
            browserName: cleanName(agent.browserName),
            browserVersion: { major, minor, build, patch: String(patch) },
            operatingSystemCleanName: cleanName(agent.operatingSystemName),
            operatingSystemVersion: { ...agent.operatingSystemVersion },
            uaClientHintsPlatformVersion,
            string: UserAgent_1.default.parse(agent, patch, uaClientHintsPlatformVersion),
        };
        const parsed = this.parse(userAgent.string);
        if (this.canTrustOsVersionForAgentString(parsed)) {
            userAgent.operatingSystemVersion = parsed.operatingSystemVersion;
        }
        else {
            this.chooseOsPatchValue(userAgent);
        }
        return userAgent;
    }
    static pickPlatformVersion(agent) {
        if (agent.uaClientHintsPlatformVersions.length) {
            return (0, utils_1.pickRandom)(agent.uaClientHintsPlatformVersions);
        }
        const { major, minor, build } = agent.operatingSystemVersion;
        return [major, minor, build].filter(x => x !== undefined && x !== null).join('.');
    }
    static canTrustOsVersionForAgentString(agentOption) {
        // Chrome 90+ started pegging the OS versions to 10.15.7
        if (agentOption.operatingSystemCleanName === 'mac-os' &&
            Number(agentOption.browserVersion.major) > 90 &&
            agentOption.operatingSystemVersion.major === '10' &&
            agentOption.operatingSystemVersion.minor === '15' &&
            agentOption.operatingSystemVersion.patch === '7') {
            return false;
        }
        // windows 11 never shows up in the os version (shows as 10)
        if (agentOption.operatingSystemCleanName === 'windows' &&
            agentOption.operatingSystemVersion.major === '10') {
            return false;
        }
        return true;
    }
    static replaceOperatingSystem(userAgent, dataUserAgentOptions) {
        const browserId = (0, BrowserData_1.createBrowserId)(userAgent);
        const realOperatingSystem = dataUserAgentOptions.find(x => x.browserId === browserId &&
            cleanName(x.operatingSystemName) === userAgent.operatingSystemCleanName &&
            isLeftVersionGreater(x.operatingSystemVersion, userAgent.operatingSystemVersion));
        if (realOperatingSystem) {
            userAgent.operatingSystemVersion = { ...realOperatingSystem.operatingSystemVersion };
            userAgent.uaClientHintsPlatformVersion = this.pickPlatformVersion(realOperatingSystem);
            this.chooseOsPatchValue(userAgent);
        }
    }
    // TODO: we need a way to pick good randomized values for these. We're tacking onto the "true" os value.
    //    We could collect valid values as part of data generation...
    static chooseOsPatchValue(userAgent) {
        userAgent.operatingSystemVersion.patch = '1';
    }
}
UserAgentOptions.parsedCached = {};
exports.default = UserAgentOptions;
/**
 * Negative when a is older, positive when newer. A macOS entry without a minor version stands for all of them.
 */
function compareOsVersions(a, b, isMac) {
    for (const key of ['major', 'minor']) {
        if (isMac && (a[key] === undefined || b[key] === undefined))
            return 0;
        const difference = Number(a[key] ?? 0) - Number(b[key] ?? 0);
        if (difference)
            return difference;
    }
    return 0;
}
function isLeftVersionGreater(a, b) {
    for (const key of ['major', 'minor', 'patch', 'build']) {
        const aValue = Number(a[key] ?? 0);
        const bValue = Number(b[key] ?? 0);
        if (aValue > bValue)
            return true;
        if (aValue < bValue)
            return false;
    }
    return false;
}
const cleanCache = {};
function cleanName(name) {
    cleanCache[name] ??= name.toLowerCase().replace(/[^a-z]+/, '-');
    return cleanCache[name];
}
//# sourceMappingURL=UserAgentOptions.js.map