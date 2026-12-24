import { IRunner, IRunnerFilter } from '@double-agent/runner/interfaces/IRunnerFactory';
import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
import ISessionPage from '@double-agent/collect/interfaces/ISessionPage';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';

let isShuttingDown = false;
ShutdownHandler.register(() => {
  isShuttingDown = true;
});
export default abstract class BaseRunner implements IRunner {
  public currentPage?: ISessionPage;
  public isFirst = true;

  public async run(assignment: IAssignment, filters?: IRunnerFilter): Promise<void> {
    try {
      console.log('--------------------------------------');
      console.log('STARTING ', assignment.id, assignment.userAgentString);

      let counter = 1;
      // biome-ignore lint/style/useConst: assigned later
      for (let [pluginId, pages] of Object.entries(assignment.pagesByPlugin)) {
        if (filters?.onlyRunPluginIds && !filters?.onlyRunPluginIds.includes(pluginId)) {
          console.log('SKIPPING: ', pluginId);
          continue;
        }

        for (const page of pages) {
          if (isShuttingDown) {
            console.log('SHUTTING DOWN, skipping remaining steps');
            return;
          }
          this.currentPage = page;
          const step = `[${assignment.sessionId}.${counter}]`;
          await this.runPage(assignment, page, step);
          this.isFirst = false;
          counter += 1;
        }
      }
      console.log(`[%s.✔] FINISHED ${assignment.id}`, assignment.sessionId);
    } catch (err) {
      console.log('[%s.x] Error on %s', assignment.sessionId, this.currentPage?.url, err);
      throw err;
    }
    console.log('--------------------------------------');
  }

  /**
   * For a page whose script opens the next page (#300): waits until the browser has left it, so the next step finds
   * the next page already open instead of opening it itself.
   */
  protected async waitForUrlChange(
    page: ISessionPage,
    currentUrl: () => string | Promise<string>,
    timeoutMs = 60e3,
  ): Promise<void> {
    const end = Date.now() + timeoutMs;
    while ((await currentUrl()) === page.url) {
      if (Date.now() > end) throw new Error(`${page.url} did not open the next page itself`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  abstract stop(): Promise<void>;
  abstract runPage(assignment: IAssignment, page: ISessionPage, step: string): Promise<void>;
}
