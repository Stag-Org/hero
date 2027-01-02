import * as Fs from 'fs';
import { importConcurrency, requireAll, requireTunnel } from './requiredInputs';
import Queue from 'p-queue';
import { By, until, Builder, Capabilities, WebDriver } from 'selenium-webdriver';
import Axios from 'axios';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import * as http from 'http';
import { createServer } from 'http';
import * as BrowserStack from 'browserstack-local';
import { createOsId, createOsVersion } from '../lib/OsUtils';
import { browserIdFromCapability } from '../lib/BrowserUtils';
import { getDataFilePath } from '../lib/paths';

const userAgentsPath = getDataFilePath('external-raw/browserstack/userAgents.json');

const drivers = new Set<WebDriver>();
const port = 8099;
const userAgentsData = JSON.parse(Fs.readFileSync(userAgentsPath, 'utf8'));
const userAgentsIds: Set<string> = new Set(userAgentsData.map((x: { id: string }) => x.id));

let isStopping = false;
ShutdownHandler.register(() => {
  isStopping = true;
  return Promise.allSettled([...drivers].map(x => x.quit()));
});

export default async function importBrowserstackUserAgents(): Promise<void> {
  const queue = new Queue({ concurrency: importConcurrency(process.env.BROWSERSTACK_PARALLEL) });
  const browserStack = await createBrowserStackTunnel();
  let server: http.Server | undefined;
  try {
    server = await createTestServer();

    const capabilities = await Axios.get('https://api.browserstack.com/automate/browsers.json', {
      auth: {
        username: requireEnv('BROWSERSTACK_USER'),
        password: requireEnv('BROWSERSTACK_ACCESS_KEY'),
      },
    }).then(x => x.data.filter((capability: { real_mobile?: boolean }) => !capability.real_mobile));

    const todoList: { osId: string; id: string; capability: any }[] = [];

    for (let i = 0; i < capabilities.length; i += 1) {
      const capability = capabilities[i];
      const { browser, browser_version, os, os_version } = capability;
      if (browser_version.includes('beta') || os_version.includes('beta')) continue;

      if (browser === 'chrome' && parseFloat(browser_version) <= 120) continue;
      if (browser === 'firefox' && parseFloat(browser_version) < 100) continue;
      if (browser === 'safari' && parseFloat(browser_version) < 11) continue;
      if (browser === 'edge' && parseFloat(browser_version) < 100) continue;
      if (browser === 'opera') continue; // can't get opera to work with selenium
      // eg BROWSER_ID=chrome-158 (the Profiles workflow's browserId input): only that browser's versions
      const browserId = browserIdFromCapability(browser, browser_version);
      if (
        process.env.BROWSER_ID &&
        browserId !== process.env.BROWSER_ID &&
        !browserId.startsWith(process.env.BROWSER_ID + '-')
      )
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
      const [osFromId, osVersion] = id.split('--').pop()!.split('-');
      const osName = osFromId === 'OS X' ? 'Mac OS' : 'Windows';
      const osId = createOsId({ name: osName, version: createOsVersion(osName, osVersion, '') });
      // a macOS name not in the map yet has no version: storing it would leave an id nothing can read
      if (!/^(mac-os|windows)-\d+(-\d+)?$/.test(osId)) {
        console.warn(
          `SKIPPING ${id}: add "${os_version}" to data/os-mappings/${osName === 'Mac OS' ? 'macOsNameToVersionMap' : 'winOsNameToVersionMap'}.json`,
        );
        continue;
      }
      userAgentsIds.add(id);
      todoList.push({ osId, id, capability });
    }

    console.log(`TOTAL OF ${capabilities.length} browsers. ${todoList.length} need Processing.`);
    console.log('---------------------');

    const before = userAgentsData.length;
    const tasks = todoList.map(({ capability, osId, id }, i) =>
      queue.add(() => getRunnerForAgent(capability, osId, id, i)),
    );
    await requireAll(tasks, () => {
      if (userAgentsData.length === before) return;
      Fs.writeFileSync(userAgentsPath, `${JSON.stringify(userAgentsData, null, 2)}\n`);
    });
    const added = userAgentsData.length - before;
    if (added !== todoList.length) throw new Error('Incomplete import');
    console.log('Finished importing ' + added + ' browsers');
  } finally {
    await Promise.allSettled([
      ...[...drivers].map(async x => x.quit()),
      new Promise<void>(resolve => browserStack.stop(resolve)),
    ]);
    drivers.clear();
    server?.close();
  }
}

async function getRunnerForAgent(
  agent: { browserName: string; browser_version: string; os: string; os_version: string },
  osId: string,
  id: string,
  i: number,
): Promise<void> {
  if (isStopping) throw new Error('Import interrupted');
  const capabilities: Capabilities & any = {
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

  let driver: WebDriver | undefined;
  try {
    console.log(
      `${i} - Running ${agent.browserName} ${agent.browser_version} on ${agent.os} ${agent.os_version}`,
    );
    driver = await new Builder()
      .usingServer('https://hub.browserstack.com/wd/hub')
      .withCapabilities(capabilities)
      .build();
    drivers.add(driver);

    await driver.get(`http://localhost:${port}`);
    console.log(`${i} - loaded url`);

    const body = await driver.wait(until.elementLocated(By.css('#userAgent')), 10e3);
    const useragent = await driver.wait(until.elementIsVisible(body)).getText();

    userAgentsData.push({ id, string: useragent, osId });

    console.log(`${i} - USERAGENT: `, useragent);
  } catch (error) {
    console.error('ERROR getting useragent for profile', agent, error);
    throw error;
  } finally {
    if (driver) {
      drivers.delete(driver);
      await driver.quit();
    }
  }
}

async function createBrowserStackTunnel(): Promise<BrowserStack.Local> {
  const browserStack = new BrowserStack.Local();
  console.log(`ESTABLISHING BROWSERSTACK TUNNEL`);
  await requireTunnel(resolve =>
    browserStack.start({ key: requireEnv('BROWSERSTACK_ACCESS_KEY') }, resolve),
  );
  ShutdownHandler.register(() => new Promise<void>(resolve => browserStack.stop(resolve)));
  console.log('ESTABLISHED BrowserStackLocal');
  return browserStack;
}

async function createTestServer(): Promise<http.Server> {
  const server = createServer((req, res) => {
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
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });
  ShutdownHandler.register(() => new Promise(resolve => server.close(resolve)));
  return server;
}

function titleize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} to run this script`);
  return value;
}
