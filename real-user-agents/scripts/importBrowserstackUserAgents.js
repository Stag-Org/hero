"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = importBrowserstackUserAgents;
const Fs = __importStar(require("fs"));
const requiredInputs_1 = require("./requiredInputs");
const p_queue_1 = __importDefault(require("p-queue"));
const selenium_webdriver_1 = require("selenium-webdriver");
const axios_1 = __importDefault(require("axios"));
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const http_1 = require("http");
const BrowserStack = __importStar(require("browserstack-local"));
const OsUtils_1 = require("../lib/OsUtils");
const BrowserUtils_1 = require("../lib/BrowserUtils");
const paths_1 = require("../lib/paths");
const userAgentsPath = (0, paths_1.getDataFilePath)('external-raw/browserstack/userAgents.json');
const drivers = new Set();
const port = 8099;
const userAgentsData = JSON.parse(Fs.readFileSync(userAgentsPath, 'utf8'));
const userAgentsIds = new Set(userAgentsData.map((x) => x.id));
let isStopping = false;
ShutdownHandler_1.default.register(() => {
    isStopping = true;
    return Promise.allSettled([...drivers].map(x => x.quit()));
});
async function importBrowserstackUserAgents() {
    const queue = new p_queue_1.default({ concurrency: (0, requiredInputs_1.importConcurrency)(process.env.BROWSERSTACK_PARALLEL) });
    const browserStack = await createBrowserStackTunnel();
    let server;
    try {
        server = await createTestServer();
        const capabilities = await axios_1.default.get('https://api.browserstack.com/automate/browsers.json', {
            auth: {
                username: requireEnv('BROWSERSTACK_USER'),
                password: requireEnv('BROWSERSTACK_ACCESS_KEY'),
            },
        }).then(x => x.data.filter((capability) => !capability.real_mobile));
        const todoList = [];
        for (let i = 0; i < capabilities.length; i += 1) {
            const capability = capabilities[i];
            const { browser, browser_version, os, os_version } = capability;
            if (browser_version.includes('beta') || os_version.includes('beta'))
                continue;
            if (browser === 'chrome' && parseFloat(browser_version) <= 120)
                continue;
            if (browser === 'firefox' && parseFloat(browser_version) < 100)
                continue;
            if (browser === 'safari' && parseFloat(browser_version) < 11)
                continue;
            if (browser === 'edge' && parseFloat(browser_version) < 100)
                continue;
            if (browser === 'opera')
                continue; // can't get opera to work with selenium
            // eg BROWSER_ID=chrome-158 (the Profiles workflow's browserId input): only that browser's versions
            const browserId = (0, BrowserUtils_1.browserIdFromCapability)(browser, browser_version);
            if (process.env.BROWSER_ID &&
                browserId !== process.env.BROWSER_ID &&
                !browserId.startsWith(process.env.BROWSER_ID + '-'))
                continue;
            console.log({ browser, browser_version });
            capability.browserName = titleize(browser);
            const id = `${capability.browserName}-${browser_version}--${os}-${os_version}`;
            if (userAgentsIds.has(id)) {
                // console.log(
                //   `${i} - FOUND ${capability.browserName} ${browser_version} on ${os} ${os_version}`,
                // );
                continue;
            }
            // NOTE: we need to create the correct OS id here because some browsers started capping the OS version sent in the
            // user agent - particularly mac 10_15_7 (https://chromestatus.com/feature/5452592194781184)
            // split always returns at least one item
            const [osFromId, osVersion] = id.split('--').pop().split('-');
            const osName = osFromId === 'OS X' ? 'Mac OS' : 'Windows';
            const osId = (0, OsUtils_1.createOsId)({ name: osName, version: (0, OsUtils_1.createOsVersion)(osName, osVersion, '') });
            // a macOS name not in the map yet has no version: storing it would leave an id nothing can read
            if (!/^(mac-os|windows)-\d+(-\d+)?$/.test(osId)) {
                console.warn(`SKIPPING ${id}: add "${os_version}" to data/os-mappings/${osName === 'Mac OS' ? 'macOsNameToVersionMap' : 'winOsNameToVersionMap'}.json`);
                continue;
            }
            userAgentsIds.add(id);
            todoList.push({ osId, id, capability });
        }
        console.log(`TOTAL OF ${capabilities.length} browsers. ${todoList.length} need Processing.`);
        console.log('---------------------');
        const before = userAgentsData.length;
        const tasks = todoList.map(({ capability, osId, id }, i) => queue.add(() => getRunnerForAgent(capability, osId, id, i)));
        await (0, requiredInputs_1.requireAll)(tasks, () => {
            if (userAgentsData.length === before)
                return;
            Fs.writeFileSync(userAgentsPath, `${JSON.stringify(userAgentsData, null, 2)}\n`);
        });
        const added = userAgentsData.length - before;
        if (added !== todoList.length)
            throw new Error('Incomplete import');
        console.log('Finished importing ' + added + ' browsers');
    }
    finally {
        await Promise.allSettled([
            ...[...drivers].map(async (x) => x.quit()),
            new Promise(resolve => browserStack.stop(resolve)),
        ]);
        drivers.clear();
        server?.close();
    }
}
async function getRunnerForAgent(agent, osId, id, i) {
    if (isStopping)
        throw new Error('Import interrupted');
    const capabilities = {
        browserName: agent.browserName,
        browserVersion: agent.browser_version,
        'bstack:options': {
            os: agent.os,
            osVersion: agent.os_version,
            buildName: 'UserAgentBuilder',
            projectName: 'Real User Agents',
            local: 'true',
            userName: process.env.BROWSERSTACK_USER,
            accessKey: process.env.BROWSERSTACK_ACCESS_KEY,
        },
        acceptSslCert: true,
    };
    let driver;
    try {
        console.log(`${i} - Running ${agent.browserName} ${agent.browser_version} on ${agent.os} ${agent.os_version}`);
        driver = await new selenium_webdriver_1.Builder()
            .usingServer('https://hub.browserstack.com/wd/hub')
            .withCapabilities(capabilities)
            .build();
        drivers.add(driver);
        await driver.get(`http://localhost:${port}`);
        console.log(`${i} - loaded url`);
        const body = await driver.wait(selenium_webdriver_1.until.elementLocated(selenium_webdriver_1.By.css('#userAgent')), 10e3);
        const useragent = await driver.wait(selenium_webdriver_1.until.elementIsVisible(body)).getText();
        userAgentsData.push({ id, string: useragent, osId });
        console.log(`${i} - USERAGENT: `, useragent);
    }
    catch (error) {
        console.error('ERROR getting useragent for profile', agent, error);
        throw error;
    }
    finally {
        if (driver) {
            drivers.delete(driver);
            await driver.quit();
        }
    }
}
async function createBrowserStackTunnel() {
    const browserStack = new BrowserStack.Local();
    console.log(`ESTABLISHING BROWSERSTACK TUNNEL`);
    await (0, requiredInputs_1.requireTunnel)(resolve => browserStack.start({ key: requireEnv('BROWSERSTACK_ACCESS_KEY') }, resolve));
    ShutdownHandler_1.default.register(() => new Promise(resolve => browserStack.stop(resolve)));
    console.log('ESTABLISHED BrowserStackLocal');
    return browserStack;
}
async function createTestServer() {
    const server = (0, http_1.createServer)((req, res) => {
        const userAgentString = req.headers['user-agent'];
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`
      <div id="userAgent">${userAgentString}</div>
      <div id="platform"></div>
      <div id="buildID"></div>
      <script>
      document.querySelector('#platform').innerText = window.navigator.platform;
      document.querySelector('#buildID').innerText = window.navigator.buildID;
      </script>
    `);
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, () => {
            server.off('error', reject);
            resolve();
        });
    });
    ShutdownHandler_1.default.register(() => new Promise(resolve => server.close(resolve)));
    return server;
}
function titleize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}
function requireEnv(name) {
    const value = process.env[name];
    if (!value)
        throw new Error(`Set ${name} to run this script`);
    return value;
}
//# sourceMappingURL=importBrowserstackUserAgents.js.map