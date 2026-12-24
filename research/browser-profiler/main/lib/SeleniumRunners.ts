import { WebDriver } from 'selenium-webdriver';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import SeleniumRunner from '@stag-org/double-agent-stacks/lib/SeleniumRunner';
import AssignmentsClient from '@double-agent/runner/lib/AssignmentsClient';
import BrowserStack from './BrowserStack';
import BrowserProfiler from '../index';
import IBrowserstackAgent from '../interfaces/IBrowserstackAgent';

export default class SeleniumRunners {
  protected runners = new Set<SeleniumRunner>();

  constructor() {
    ShutdownHandler.register(() => Promise.allSettled([...this.runners].map(x => x.stop())));
  }

  public async singleAssignment(
    agent: IBrowserstackAgent,
    userAgentId: string,
    options: ISingleAssignmentOptions = {},
  ): Promise<boolean> {
    console.log('Running agent [%s]', userAgentId, agent);
    return await this.runAssignment(
      () => BrowserStack.buildWebDriver(agent),
      agent.browser,
      agent.browser_version,
      userAgentId,
      options,
    );
  }

  /**
   * Runs one DoubleAgent assignment in a browser that buildDriver opens (on BrowserStack, or on
   * this machine for runLocalSelenium), then downloads the profiles DoubleAgent recorded.
   */
  public async runAssignment(
    buildDriver: () => Promise<WebDriver>,
    browserName: string,
    browserVersion: string,
    userAgentId: string,
    options: ISingleAssignmentOptions = {},
  ): Promise<boolean> {
    options.downloadDir ??= BrowserProfiler.userAgentDir(userAgentId);
    const { userId, rerunPluginIds, downloadDir } = options;
    const client = new AssignmentsClient(userId ?? userAgentId);
    let runner: SeleniumRunner;
    try {
      const assignment = await client.createSingleUserAgentIdAssignment(userAgentId);
      const driver = await buildDriver();
      if (!driver) return false;

      const runnerOptions = SeleniumRunner.getRunnerOptions(browserName, browserVersion);

      runner = new SeleniumRunner(driver, runnerOptions);
      this.runners.add(runner);

      // A page that hangs (e.g. the DOM extractor on a new Chrome API) would otherwise hold the
      // BrowserStack session, and with it the plan's parallel slot, until someone notices.
      const timeoutMinutes = Number(process.env.PROFILE_SESSION_TIMEOUT_MINUTES) || 30;
      let timer: NodeJS.Timeout;
      try {
        await Promise.race([
          runner.run(assignment, { onlyRunPluginIds: rerunPluginIds }),
          new Promise((_resolve, reject) => {
            timer = setTimeout(
              () => reject(new Error(`${userAgentId} took over ${timeoutMinutes} minutes`)),
              timeoutMinutes * 60e3,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }

      console.log(`DOWNLOADING ${userAgentId} to ${downloadDir}`);
      await client.downloadAssignmentProfiles(assignment.id, downloadDir);
      return true;
    } catch (error) {
      console.log('ERROR Running Agent %s', userAgentId, error);
      return false;
    } finally {
      this.runners.delete(runner);
      await runner?.stop().catch(() => null);
    }
  }
}

export interface ISingleAssignmentOptions {
  userId?: string;
  rerunPluginIds?: string[];
  downloadDir?: string;
}
