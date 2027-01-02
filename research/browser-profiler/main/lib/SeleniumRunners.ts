import { randomUUID } from 'crypto';
import * as Path from 'path';
import { promises as Fs } from 'fs';
import { WebDriver } from 'selenium-webdriver';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import SeleniumRunner from '@stag-org/double-agent-stacks/lib/SeleniumRunner';
import AssignmentsClient from '@double-agent/runner/lib/AssignmentsClient';
import BrowserStack from './BrowserStack';
import BrowserProfiler from '../index';
import IBrowserstackAgent from '../interfaces/IBrowserstackAgent';

export default class SeleniumRunners {
  public stopping = false;
  protected runners = new Set<SeleniumRunner>();

  constructor() {
    ShutdownHandler.register(() => {
      this.stopping = true;
      return Promise.allSettled([...this.runners].map(x => cleanup(() => x.stop())));
    });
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
    if (this.stopping) return false;
    options.downloadDir ??= BrowserProfiler.userAgentDir(userAgentId);
    const { userId, rerunPluginIds, downloadDir } = options;
    const client = new AssignmentsClient(userId ?? `profile-${randomUUID()}`);
    let downloaded = false;
    let staging: string;
    let runner: SeleniumRunner;
    try {
      const assignment = await client.createSingleUserAgentIdAssignment(userAgentId);
      if (this.stopping) return false;
      const driver = await buildDriver();
      if (!driver) return false;

      const runnerOptions = SeleniumRunner.getRunnerOptions(browserName, browserVersion);

      runner = new SeleniumRunner(driver, runnerOptions);
      this.runners.add(runner);
      if (this.stopping) return false;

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
      if (this.stopping) return false;
      await Fs.mkdir(Path.dirname(downloadDir), { recursive: true });
      staging = await Fs.mkdtemp(Path.join(Path.dirname(downloadDir), '.assignment-'));
      await client.downloadAssignmentProfiles(assignment.id, staging);
      downloaded = true;
      const files = (await Fs.readdir(staging, { withFileTypes: true }))
        .filter(entry => entry.isFile() && /\.json(\.gz)?$/.test(entry.name))
        .map(entry => entry.name);
      // Only this attempt can satisfy the requested outputs.
      if (
        !files.length ||
        rerunPluginIds?.some(
          id =>
            !files.some(
              file =>
                file === id + '.json' || file === id + '.json.gz' || file.startsWith(id + '--'),
            ),
        )
      )
        return false;
      if (this.stopping) return false;
      await Fs.mkdir(downloadDir, { recursive: true });
      for (const file of files)
        await Fs.rename(Path.join(staging, file), Path.join(downloadDir, file));
      return !this.stopping;
    } catch (error) {
      console.log('ERROR Running Agent %s', userAgentId, error);
      return false;
    } finally {
      this.runners.delete(runner);
      // A successful single download is itself terminal on the controller.
      await Promise.all([
        runner && cleanup(() => runner.stop()),
        !downloaded && cleanup(() => client.finish()),
        staging && Fs.rm(staging, { recursive: true, force: true }),
      ]);
    }
  }
}

export interface ISingleAssignmentOptions {
  userId?: string;
  rerunPluginIds?: string[];
  downloadDir?: string;
}

async function cleanup(stop: () => Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout;
  try {
    await Promise.race([
      Promise.resolve().then(stop),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Cleanup timed out after 10 seconds')), 10_000);
      }),
    ]);
  } catch (error) {
    console.warn('Assignment cleanup failed', error);
  } finally {
    clearTimeout(timer);
  }
}
