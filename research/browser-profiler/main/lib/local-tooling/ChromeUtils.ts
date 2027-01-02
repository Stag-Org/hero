import { ChildProcess, spawn, spawnSync } from 'child_process';
import * as ChromeLauncher from 'chrome-launcher';
import { LaunchedChrome } from 'chrome-launcher';
// import = require: chrome-remote-interface exports a function, which a namespace import can't call (#375)
import CDP = require('chrome-remote-interface');
import ChromeApp from '@stag-org/chrome-app';
import { getDownloadRequest } from '@stag-org/chrome-app/lib/installChrome';
import Axios from 'axios';

let chromeProcess: ChildProcess;

/**
 * Returns a url that Docker can download the Linux Chrome tarball from without credentials.
 * Stag-Org/chrome-versions is private, so with a token this resolves the GitHub API asset url
 * to the short-lived signed storage url it redirects to (valid for a few minutes).
 */
export async function getChromeDownloadUrlForLinux(fullVersion: string): Promise<string> {
  const { url, headers } = await getDownloadRequest(
    fullVersion,
    `chrome_${fullVersion}_linux.tar.gz`,
  );
  if (!headers) return url;

  const response = await Axios.get(url, {
    headers,
    maxRedirects: 0,
    validateStatus: status => status >= 200 && status < 400,
    responseType: 'stream',
  });
  response.data.destroy?.();
  const location = response.headers.location;
  if (!location) throw new Error(`Expected a redirect for Chrome ${fullVersion} from ${url}`);
  return location;
}

let counter = 0;
export async function startChromeAndLoadUrl(
  executablePath: string,
  url: string,
  headType: string,
  automationType: string,
  majorVersion: number,
): Promise<void> {
  if (chromeProcess) throw new Error('Chrome already started');

  const chromeFlags = [
    '--disable-gpu',
    '--allow-running-insecure-content',
    '--ignore-certificate-errors',
    '--no-default-browser-check',
    '--no-first-run',
    '--use-mock-keychain',
    '--disable-features=MediaRouter,DialMediaRouteProvider', // remove chrome window prompt
    `--user-data-dir=/tmp/${Date.now()}-${(counter += 1)}`,
  ];
  if (headType === 'headless') {
    if (majorVersion >= 109) {
      chromeFlags.push('--headless=new');
    } else {
      chromeFlags.push('--headless');
    }
  }

  if (automationType === 'devtools') {
    const chrome = await launchLocalDevtoolsChrome(executablePath, chromeFlags);
    await navigateDevtoolsToUrl(url, chrome.port);
  } else {
    const command = `"${executablePath}" ${chromeFlags.join(' ')} "${url}"`;
    console.log('starting', command);
    chromeProcess = spawn(command, { shell: true }); // , stdio: 'pipe'
    chromeProcess.on('error', error => console.log('CHROME PROCESS ERROR: ', error));
    process.on('exit', () => stopChrome());
    process.on('SIGTERM', () => stopChrome());
    chromeProcess.stderr.setEncoding('utf8');
    chromeProcess.stdout.setEncoding('utf8');
    chromeProcess.stderr.pipe(process.stderr);
    chromeProcess.stdout.pipe(process.stdout);
  }
}

export async function stopChrome(): Promise<void> {
  if (chromeProcess) {
    if (process.platform === 'win32') {
      // kill() ends only the shell that started Chrome there
      spawnSync('taskkill', ['/pid', String(chromeProcess.pid), '/T', '/F']);
    } else {
      chromeProcess.kill();
    }
    await new Promise(resolve => setTimeout(resolve, 1e3));
    chromeProcess = undefined;
  }
}

export function getChromeExecutablePath(fullVersion: string): string {
  return new ChromeApp(fullVersion).executablePath;
}

export function installChrome(fullVersion: string): Promise<void> {
  return new ChromeApp(fullVersion).install();
}

// INTERNAL /////////

async function launchLocalDevtoolsChrome(
  chromePath: string,
  chromeFlags: string[],
): Promise<LaunchedChrome> {
  const launchedProcess = await ChromeLauncher.launch({
    chromePath,
    chromeFlags: [...chromeFlags, '--enable-automation'],
    ignoreDefaultFlags: true,
    logLevel: 'verbose',
  });
  chromeProcess = launchedProcess.process;
  return launchedProcess;
}

async function connect(port: number, retries = 5): Promise<CDP> {
  try {
    return await CDP({ port });
  } catch (err) {
    if (retries <= 0) throw err;
    console.log(`Retrying on port ${port}`);
    await new Promise(resolve => setTimeout(resolve, 1e3));
    return connect(port, retries - 1);
  }
}

export async function navigateDevtoolsToUrl(
  url: string,
  developerToolsPort: number,
  open = connect,
): Promise<void> {
  let client;
  try {
    client = await open(developerToolsPort);
    console.log('Connected to chrome devtools (%s)', developerToolsPort);
    const { Network, Page, Runtime, Log } = client;
    await Network.enable();
    const shouldLogConsole =
      process.env.DOM_CONSOLE === '1' || process.env.DOM_EXTRACTOR_DEBUG === '1';
    if (shouldLogConsole) {
      await Runtime.enable();
      await Log.enable();
      Runtime.consoleAPICalled(event => {
        const args = (event.args || []).map(x => x.value ?? x.description ?? x.type).join(' ');
        console.log(`[chrome-console] ${event.type}: ${args}`);
      });
      Runtime.exceptionThrown(event => {
        const details = event.exceptionDetails;
        const desc = details.exception?.description ?? details.text;
        console.log(`[chrome-exception] ${desc}`);
      });
      Log.entryAdded(event => {
        console.log(`[chrome-log] ${event.entry.level}: ${event.entry.text}`);
      });
    }
    await Page.enable();
    const navigation = await Page.navigate({ url });
    if (navigation.errorText) throw new Error('Navigation failed: ' + navigation.errorText);
    // Close the client after page load (or timeout) to avoid leaking connections.
    await Promise.race([
      Page.loadEventFired(),
      new Promise<void>(resolve => setTimeout(resolve, 5_000)),
    ]);
  } catch (err) {
    console.error('DEVTOOLS ERROR: ', err);
    // the caller would otherwise wait for a page Chrome never loads (#375)
    throw err;
  } finally {
    if (client) {
      await client.close();
    }
  }
}
