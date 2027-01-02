import '../env';
import Queue from 'p-queue';
import { createUserAgentIdFromIds } from '@double-agent/config';
import RealUserAgents from '@stag-org/real-user-agents';
import getAllPlugins from '@double-agent/collect/lib/getAllPlugins';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import BrowserProfiler from '../index';
import BrowserStack from '../lib/BrowserStack';
import SeleniumRunners from '../lib/SeleniumRunners';

// configure plugins to re-run

export default async function runBrowserstack(): Promise<void> {
  BrowserProfiler.init();
  const runners = new SeleniumRunners();

  let totalCount = 0;
  let completed = 0;
  const failed: string[] = [];
  // how many BrowserStack sessions run at once: your plan's parallel limit (the 1-parallel plan needs 1)
  const queue = new Queue({ concurrency: Number(process.env.BROWSERSTACK_PARALLEL) || 5 });
  ShutdownHandler.register(() => {
    queue.clear();
    queue.pause();
  });
  const plugins = getAllPlugins();
  console.log('RUNNING X ACTIVE PLUGINS', plugins.length);

  for (const agent of RealUserAgents.all()) {
    const userAgentId = createUserAgentIdFromIds(agent.operatingSystemId, agent.browserId);
    const operatingSystem = RealUserAgents.getOperatingSystem(agent.operatingSystemId);
    const browser = RealUserAgents.getBrowser(agent.browserId);
    if (!browser) {
      console.log('RealUserAgents is missing browser: ', agent.operatingSystemId, agent.browserId);
      continue;
    }

    // too old for the double agent suite
    if (browser.name === 'Firefox' && Number(browser.version.major) < 100) continue;
    // TODO: The dom environment plugin hangs <= 94. Need to investigate for scraper report eventually
    if (browser.name === 'Chrome' && Number(browser.version.major) < 121) continue;
    if (browser.name === 'Edge' && Number(browser.version.major) < 95) continue;
    if (browser.name === 'Safari' && Number(browser.version.major) < 13) continue;
    // no support for Promises, lambdas... detections need refactor for support
    if (browser.name === 'IE') continue;
    if (process.env.BROWSER_ID && !browser.id.includes(process.env.BROWSER_ID)) continue;

    // Safari has no SharedWorker before version 16: the DOM plugin's shared worker page would never finish, and the
    // session's other profiles would be lost with it
    const hasSharedWorkers = browser.name !== 'Safari' || Number(browser.version.major) >= 16;
    const rerunPluginIds = BrowserProfiler.findMissingPlugins(
      userAgentId,
      plugins.filter(x => hasSharedWorkers || x.id !== 'browser-dom-environment'),
    );
    if (!rerunPluginIds.length) continue;
    console.log('RERUNNING PLUGINS', { rerunPluginIds, userAgentId });

    const browserStackAgent = await BrowserStack.createAgent(operatingSystem, browser);
    if (!browserStackAgent) continue;

    void queue
      .add(async () => {
        const success = await runners.singleAssignment(browserStackAgent, userAgentId, {
          rerunPluginIds,
        });
        if (success) completed++;
        else failed.push(userAgentId);
      })
      .catch(error => {
        console.error(userAgentId, error);
        failed.push(userAgentId);
      });
    totalCount += 1;
  }

  await queue.onIdle();

  console.log(''.padEnd(100, '-'));
  console.log(completed, 'completed browser profiles out of', totalCount);
  if (completed !== totalCount)
    throw new Error('Browser profiles incomplete: ' + failed.join(', '));
  console.log(''.padEnd(100, '-'));
}

// pnpm run profile:clean tls-clienthello,http2-session (the Profiles workflow's clearPlugins input)
export function cleanProfiles(): void {
  BrowserProfiler.init();
  const removePluginIds =
    process.argv[1]
      ?.split(',')
      ?.map(x => x.trim())
      .filter(Boolean) ?? [];
  console.log('REMOVING plugin-ids', removePluginIds);
  // remove files of plugins we want to rerun, comment this out on subsequent runs
  if (removePluginIds.length) {
    BrowserProfiler.cleanPluginProfiles(removePluginIds);
  }
}
