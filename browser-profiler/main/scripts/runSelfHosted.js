"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = runSelfHosted;
exports.toOsId = toOsId;
require("../env");
const Fs = require("fs");
const Path = require("path");
const axios_1 = require("axios");
const selenium_webdriver_1 = require("selenium-webdriver");
const chrome_1 = require("selenium-webdriver/chrome");
const getAllPlugins_1 = require("@double-agent/collect/lib/getAllPlugins");
const config_1 = require("@double-agent/config");
const index_1 = require("../index");
const SeleniumRunners_1 = require("../lib/SeleniumRunners");
const runBrowserstackDoms_1 = require("./runBrowserstackDoms");
/**
 * The self-hosted alternative to runBrowserstack + runBrowserstackDoms.
 *
 * Instead of renting browsers from BrowserStack, it drives real Chrome on machines you control. Each
 * machine runs only Chrome and a matching chromedriver (see browser-profiler/self-hosted/); this
 * script can run anywhere that has this repo built and browser-profile-data cloned next to it.
 *
 *   SELENIUM_URLS="http://localhost:9515 http://203.0.113.7:9515" \
 *     pnpm --filter @stag-org/unblocked-browser-profiler run profile:self-hosted
 *
 * For each URL it:
 *   1. opens Chrome and works out the OS and Chrome version from the browser itself
 *      (e.g. windows-11--chrome-159-0), or uses OS_ID if you set it
 *   2. runs the full DoubleAgent assignment and saves profiles/<userAgentId>/ (only plugins missing there)
 *   3. runs the DOM assignment again and saves profiled-doms/browserstack/<userAgentId>--headed-selenium/,
 *      the same two outputs, in the same places, as the BrowserStack scripts
 *   4. records the browser's user agent in real-user-agents' browserstack/userAgents.json, which
 *      importBrowserstackUserAgents fills when BrowserStack is used
 *
 * MACHINE_NAME=<name> profiles a further machine of a user agent that already has a profile: the profile goes to
 * profiles/<userAgentId>@<name>/, which DoubleAgent merges with the others into its probes, and steps 3 and 4 are
 * skipped (the emulator data keeps using the main profile).
 */
async function runSelfHosted() {
    index_1.default.init();
    const urls = (process.env.SELENIUM_URLS ?? '').split(/[\s,]+/).filter(Boolean);
    if (!urls.length) {
        throw new Error('Set SELENIUM_URLS to the chromedriver address(es), e.g. http://localhost:9515');
    }
    if (!process.env.DA_COLLECT_CONTROLLER_HOST) {
        throw new Error('Set DA_COLLECT_CONTROLLER_HOST, e.g. http://da.example.com:3000');
    }
    const controllerHost = new URL(process.env.DA_COLLECT_CONTROLLER_HOST).hostname;
    if (!process.env.DA_CONTROLLER_TOKEN &&
        !['localhost', '127.0.0.1', '[::1]'].includes(controllerHost)) {
        throw new Error(`Set DA_CONTROLLER_TOKEN to the token of the collect-controller at ${controllerHost} (DA_CONTROLLER_TOKEN in its ~/double-agent/.env)`);
    }
    const runners = new SeleniumRunners_1.default();
    const plugins = (0, getAllPlugins_1.default)();
    const domPlugin = plugins.find(x => x.id === 'browser-dom-environment');
    const results = [];
    // PLUGIN_IDS=a,b limits a run to those plugins (and skips the DOM dump unless browser-dom-environment is one)
    const machineName = process.env.MACHINE_NAME?.trim();
    if (machineName && !/^[a-z0-9-]+$/.test(machineName)) {
        throw new Error('MACHINE_NAME may only hold lower-case letters, digits and dashes');
    }
    const onlyPluginIds = (process.env.PLUGIN_IDS ?? '')
        .split(',')
        .map(x => x.trim())
        .filter(Boolean);
    for (const url of urls) {
        const machine = await identifyMachine(url);
        const { userAgentId, browserVersion, userAgentString } = machine;
        console.log('------------------------------------------------------------');
        console.log('%s is %s', url, userAgentId, { userAgentString });
        if (process.env.BROWSER_ID && !userAgentId.includes(process.env.BROWSER_ID)) {
            results.push(`${userAgentId}: skipped, not ${process.env.BROWSER_ID}`);
            continue;
        }
        const buildDriver = () => createDriver(url);
        // 1. The profile (every plugin)
        const profileDirName = machineName ? `${userAgentId}@${machineName}` : userAgentId;
        let rerunPluginIds = index_1.default.findMissingPlugins(profileDirName, plugins);
        if (onlyPluginIds.length)
            rerunPluginIds = rerunPluginIds.filter(x => onlyPluginIds.includes(x));
        let profileOk = true;
        if (rerunPluginIds.length) {
            console.log('RUNNING PLUGINS', { rerunPluginIds, userAgentId, profileDirName });
            profileOk = await runners.runAssignment(buildDriver, 'Chrome', browserVersion, userAgentId, {
                rerunPluginIds,
                downloadDir: index_1.default.userAgentDir(profileDirName),
            });
        }
        else {
            console.log('FOUND all plugins for %s... skipping profile', profileDirName);
        }
        if (machineName) {
            results.push(`${profileDirName}: profile ${profileOk ? 'ok' : 'FAILED'}`);
            continue;
        }
        // 2. The second DOM dump (needs the first, from the profile)
        const domDir = Path.join(runBrowserstackDoms_1.baseDomsDir, `${userAgentId}--${runBrowserstackDoms_1.features}`);
        const domFiles = Fs.existsSync(domDir) ? Fs.readdirSync(domDir).length : 0;
        let domStatus = 'ok';
        if (!profileOk) {
            domStatus = 'not run';
        }
        else if (onlyPluginIds.length && !onlyPluginIds.includes(domPlugin.id)) {
            domStatus = 'skipped (PLUGIN_IDS)';
        }
        else if (domFiles >= domPlugin.outputFiles * 2) {
            domStatus = 'already there';
        }
        else {
            const domOk = await (0, runBrowserstackDoms_1.saveSecondDomProfile)(options => runners.runAssignment(buildDriver, 'Chrome', browserVersion, userAgentId, options), userAgentId, domDir);
            domStatus = domOk ? 'ok' : 'FAILED';
        }
        recordUserAgent(machine);
        results.push(`${userAgentId}: profile ${profileOk ? 'ok' : 'FAILED'}, DOM dump ${domStatus}`);
    }
    console.log(''.padEnd(100, '-'));
    for (const line of results)
        console.log(line);
    console.log(`Data is in ${index_1.default.dataDir}; commit and push it from there.`);
    console.log(''.padEnd(100, '-'));
    if (results.some(x => x.includes('FAILED')))
        process.exitCode = 1;
}
async function createDriver(url) {
    // The same Chrome switches BrowserStack.ts sends
    const options = new chrome_1.Options();
    options.addArguments('--disable-blink-features=AutomationControlled', '--disable-site-isolation-trials');
    options.excludeSwitches('enable-automation', 'disable-background-networking', 'safebrowsing-disable-auto-update');
    // Extra switches, space-separated: for testing only, since they change what DoubleAgent records
    if (process.env.CHROME_ARGS)
        options.addArguments(...process.env.CHROME_ARGS.split(' ').filter(Boolean));
    if (process.env.CHROME_BINARY)
        options.setChromeBinaryPath(process.env.CHROME_BINARY);
    return await new selenium_webdriver_1.Builder()
        .usingServer(url)
        .withCapabilities(selenium_webdriver_1.Capabilities.chrome())
        .setChromeOptions(options)
        .build();
}
/**
 * Works out the machine's OS from chromedriver, which runs on it. The user agent can't say: Chrome
 * freezes it at Windows 10 and macOS 10.15.7.
 */
async function identifyMachine(url) {
    const status = await axios_1.default.get(`${url.replace(/\/$/, '')}/status`);
    const os = status.data.value.os;
    const osId = process.env.OS_ID || toOsId(os.name, os.version);
    if (!osId)
        throw new Error(`Can't tell the OS of ${url} (${os.name} ${os.version}). Set OS_ID.`);
    const driver = await createDriver(url);
    try {
        const browserVersion = (await driver.getCapabilities()).getBrowserVersion();
        const userAgentString = await driver.executeScript('return navigator.userAgent');
        const major = browserVersion.split('.')[0];
        return {
            url,
            osId,
            browserVersion,
            userAgentId: (0, config_1.createUserAgentIdFromIds)(osId, `chrome-${major}-0`),
            userAgentString,
        };
    }
    finally {
        await driver.quit().catch(() => null);
    }
}
/** Maps chromedriver's OS name and version (e.g. "Windows NT" 10.0.26100, "Mac OS X" 15.5.0) to an OS id. */
function toOsId(name, version) {
    const [major, minor, build] = (version ?? '').split('.').map(Number);
    if (/windows/i.test(name)) {
        if (major !== 10)
            return null;
        // Windows 11 still says 10.0; only its build number (22000 and up) tells them apart.
        // Windows Server 2022 and 2025 look the same, so use a desktop Windows image.
        return build >= 22000 ? 'windows-11' : 'windows-10';
    }
    if (/mac/i.test(name)) {
        if (!major)
            return null;
        // 10.x keeps its minor version (mac-os-10-15); 11 and later are mac-os-<major>
        return major === 10 ? `mac-os-10-${minor}` : `mac-os-${major}`;
    }
    if (/linux/i.test(name))
        return 'linux';
    return null;
}
function recordUserAgent(machine) {
    // RealUserAgents only knows Windows and macOS (Linux data comes from profile:dom-local's Docker runs)
    if (machine.osId === 'linux')
        return;
    const path = Path.resolve(__dirname, '../../../../real-user-agents/data/external-raw/browserstack/userAgents.json');
    if (!Fs.existsSync(path)) {
        console.log("Didn't record the user agent: %s not found", path);
        return;
    }
    const data = JSON.parse(Fs.readFileSync(path, 'utf8'));
    if (data.some(x => x.osId === machine.osId && x.string === machine.userAgentString))
        return;
    const [major] = machine.browserVersion.split('.');
    const os = machine.osId.startsWith('windows') ? 'Windows' : 'OS X';
    const osVersion = machine.osId.replace(/^(windows|mac-os)-/, '').replace(/-/g, '.');
    data.push({
        id: `Chrome-${major}.0--${os}-${osVersion}`,
        string: machine.userAgentString,
        osId: machine.osId,
    });
    Fs.writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
    console.log('Recorded the user agent in %s', path);
}
//# sourceMappingURL=runSelfHosted.js.map