import '../env';
import { promises as Fs } from 'fs';
import { randomUUID } from 'crypto';
import { isPairCurrent, publishPair } from '../lib/domPair';
import * as Path from 'path';
import getAllPlugins from '@double-agent/collect/lib/getAllPlugins';
import Queue from 'p-queue';
import { existsAsync } from '@stag-org/commons/lib/fileUtils';
import RealUserAgents from '@stag-org/real-user-agents';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import BrowserProfiler from '../index';
import IBrowserstackAgent from '../interfaces/IBrowserstackAgent';
import SeleniumRunners, { ISingleAssignmentOptions } from '../lib/SeleniumRunners';
import BrowserStack from '../lib/BrowserStack';

export const baseDomsDir = Path.resolve(BrowserProfiler.profiledDoms, 'browserstack');
const runners = new SeleniumRunners();

export const features = 'headed-selenium';
const browserDomPlugin = getAllPlugins().find(x => x.id === 'browser-dom-environment');

export default async function runBrowserstack(): Promise<void> {
  let totalCount = 0;

  // how many BrowserStack sessions run at once: your plan's parallel limit (the 1-parallel plan needs 1)
  const queue = new Queue({ concurrency: Number(process.env.BROWSERSTACK_PARALLEL) || 5 });
  ShutdownHandler.register(() => {
    queue.clear();
  });

  for (const userAgentId of BrowserProfiler.userAgentIds) {
    const { browserId, operatingSystemId } =
      BrowserProfiler.extractMetaFromUserAgentId(userAgentId);
    const operatingSystem = RealUserAgents.getOperatingSystem(operatingSystemId);
    const browser = RealUserAgents.getBrowser(browserId);
    if (!browser) {
      console.log('RealUserAgents is missing browser: ', operatingSystemId, browserId);
      continue;
    }
    // eg linux, which only self-hosted machines profile
    if (!operatingSystem) {
      console.log('RealUserAgents is missing operating system: ', operatingSystemId, browserId);
      continue;
    }

    if (browser.name === 'Firefox' && Number(browser.version.major) < 100) continue;
    // TODO: The dom environment plugin hangs <= 94. Need to investigate for scraper report eventually
    if (browser.name === 'Chrome' && Number(browser.version.major) < 125) continue;
    if (browser.name === 'Edge' && Number(browser.version.major) < 95) continue;
    // no SharedWorker before 16, so the DOM can't be collected (see runBrowserstack)
    if (browser.name === 'Safari' && Number(browser.version.major) < 16) continue;
    // no support for Promises, lambdas... detections need refactor for support
    if (browser.name === 'IE') continue;
    if (process.env.BROWSER_ID && !browser.id.includes(process.env.BROWSER_ID)) continue;

    // 1. Does this need to run? Clean up as needed.
    const domDir = Path.join(baseDomsDir, `${userAgentId}--${features}`);
    if (await hasCurrentDoms(userAgentId, domDir)) {
      console.log(`FOUND ${userAgentId}--${features}... skipping`);
      continue;
    }
    if (BrowserProfiler.findMissingPlugins(userAgentId, [browserDomPlugin]).length) {
      console.log(`${userAgentId} has no complete first DOM dump: collect its profile first`);
      continue;
    }
    if (await existsAsync(domDir)) {
      console.log(`FOUND INCOMPLETE OR OLD ${userAgentId}--${features}... REDOING`);
    }

    const browserStackAgent = await BrowserStack.createAgent(operatingSystem, browser);
    if (!browserStackAgent) continue;

    void queue.add(createSecondDomProfile.bind(this, browserStackAgent, userAgentId, domDir));
    totalCount += 1;
  }

  console.log(`${totalCount} queued, wait for complete`, queue.size, queue.pending);
  await queue.onIdle();

  console.log(''.padEnd(100, '-'));
  console.log(`${totalCount} browser profiles`);
  console.log(''.padEnd(100, '-'));
}

async function createSecondDomProfile(
  agent: IBrowserstackAgent,
  userAgentId: string,
  domDir: string,
): Promise<void> {
  await saveSecondDomProfile(
    options => runners.singleAssignment(agent, userAgentId, options),
    userAgentId,
    domDir,
  );
}

/** Whether domDir has both dumps, and the first is still the one in the profile. */
export function hasCurrentDoms(userAgentId: string, domDir: string): Promise<boolean> {
  return isPairCurrent(
    BrowserProfiler.userAgentDir(userAgentId),
    domDir,
    browserDomPlugin.id,
    browserDomPlugin.outputFiles,
  );
}

/**
 * Collects a second browser-dom-environment dump with `run` and files it in domDir next to the one
 * from the profile run, as <file>--1.json.gz and <file>--2.json.gz.
 */
export async function saveSecondDomProfile(
  run: (options: ISingleAssignmentOptions) => Promise<boolean>,
  userAgentId: string,
  domDir: string,
): Promise<boolean> {
  await Fs.mkdir(Path.dirname(domDir), { recursive: true });
  const tmpFilesDir = await Fs.mkdtemp(Path.join(Path.dirname(domDir), '.download-'));
  try {
    const didSucceed = await run({
      rerunPluginIds: [browserDomPlugin.id],
      downloadDir: tmpFilesDir,
      userId: userAgentId + '-doms-' + randomUUID(),
    });
    if (!didSucceed) return false;
    await publishPair(
      BrowserProfiler.userAgentDir(userAgentId),
      tmpFilesDir,
      domDir,
      browserDomPlugin.id,
      browserDomPlugin.outputFiles,
    );
    return true;
  } finally {
    await Fs.rm(tmpFilesDir, { recursive: true, force: true });
  }
}
