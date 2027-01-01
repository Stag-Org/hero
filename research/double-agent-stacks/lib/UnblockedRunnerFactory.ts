import { IRunner, IRunnerFactory } from '@double-agent/runner/interfaces/IRunnerFactory';
import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
import { Pool } from '@stag-org/unblocked-agent';
import DefaultHumanEmulator from '@stag-org/default-human-emulator';
import DefaultBrowserEmulator, { IEmulatorOptions } from '@stag-org/default-browser-emulator';
import UnblockedRunner from './UnblockedRunner';

export default class UnblockedRunnerFactory implements IRunnerFactory {
  private pool = new Pool({
    plugins: [DefaultBrowserEmulator as any, DefaultHumanEmulator as any],
  });

  public runnerId(): string {
    return 'unblocked-agent';
  }

  public async startFactory(): Promise<void> {
    await this.pool.start();
  }

  public async spawnRunner(assignment: IAssignment): Promise<IRunner> {
    const { operatingSystemName, operatingSystemVersion, browserName, browserVersion } =
      assignment.browserMeta;
    try {
      const agent = this.pool.createAgent({
        customEmulatorConfig: {
          userAgentSelector: `~ ${operatingSystemName} = ${operatingSystemVersion} & ${browserName} = ${browserVersion}`,
        } as IEmulatorOptions,
      });
      try {
        const page = await agent.newPage();
        return new UnblockedRunner(agent, page);
      } catch (error) {
        await agent.close().catch(() => null);
        throw error;
      }
    } catch (error) {
      throw new Error(
        `Cannot start ${browserName} ${browserVersion} for this assignment: ${String(error)}`,
      );
    }
  }

  public async stopFactory(): Promise<void> {
    await this.pool.close();
  }
}
