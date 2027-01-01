import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import IDomState from '@stag-org/hero-interfaces/IDomState';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import CoreTab from './CoreTab';
import FlowCommand from './FlowCommand';

export default class FlowCommands {
  private readonly flowCommands: FlowCommand<any>[] = [];

  public get runningFlowCommand(): FlowCommand | undefined {
    for (let i = this.flowCommands.length - 1; i >= 0; i--)
      if (this.flowCommands[i].isRunning) return this.flowCommands[i];
    return undefined;
  }

  public get isRunning(): boolean {
    return this.flowCommands.some(x => x.isRunning);
  }

  constructor(private readonly coreTab: CoreTab) {}

  public async create<T>(
    commandFn: () => Promise<T>,
    exitState: IDomState | undefined,
    callsitePath: ISourceCodeLocation[],
    options?: IFlowCommandOptions,
  ): Promise<FlowCommand<T>> {
    const id = this.flowCommands.length + 1;
    const parentFlow = this.runningFlowCommand;

    let flowCommand: FlowCommand<T> | undefined;
    if (parentFlow) {
      const key = JSON.stringify(callsitePath);
      const slot = parentFlow.nextChildSlot(key);
      if (parentFlow.retryNumber > 0) {
        flowCommand = this.flowCommands.filter(
          x => x.parentId === parentFlow.id && JSON.stringify(x.callsitePath) === key,
        )[slot] as FlowCommand<T> | undefined;
        if (flowCommand) {
          flowCommand.prepareRetry(commandFn, exitState, options);
          return flowCommand;
        }
      }
    }

    flowCommand = new FlowCommand(
      this.coreTab,
      commandFn,
      exitState,
      id,
      parentFlow,
      callsitePath,
      options,
    );
    this.flowCommands.push(flowCommand);
    await this.coreTab.commandQueue.runOutOfBand(
      'Tab.registerFlowCommand',
      flowCommand.id,
      flowCommand.parentId,
      callsitePath,
    );

    return flowCommand;
  }

  public didRunFlowHandlers(): void {
    for (const flowCommand of this.flowCommands) {
      if (flowCommand.isRunning) flowCommand.isFlowStateChanged = true;
    }
  }
}
