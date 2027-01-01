import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import IDomState from '@stag-org/hero-interfaces/IDomState';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import CoreTab from './CoreTab';
import DomStateHandler from './DomStateHandler';
import IFlowCommand from '../interfaces/IFlowCommand';
import CoreCommandQueue from './CoreCommandQueue';

export default class FlowCommand<T = void> implements IFlowCommand {
  public retryNumber = 0;

  public get isComplete(): Promise<boolean> {
    if (this.exitHandler) {
      return this.exitHandler.check();
    }
    return Promise.resolve(true);
  }

  private get commandQueue(): CoreCommandQueue {
    return this.coreTab.commandQueue;
  }

  public get parentId(): number | undefined {
    return this.parent?.id;
  }

  public isRunning = false;
  public isFlowStateChanged = false;
  options: IFlowCommandOptions;
  private readonly childSlots = new Map<string, number>();

  private exitHandler?: DomStateHandler;
  // set by the first run; only read on a retry after that run
  private lastResult!: T;

  constructor(
    private readonly coreTab: CoreTab,
    private runCommandsFn: () => Promise<T>,
    exitState: IDomState | undefined,
    readonly id: number,
    readonly parent: FlowCommand | undefined,
    readonly callsitePath: ISourceCodeLocation[],
    options?: IFlowCommandOptions,
  ) {
    this.options = options ?? { maxRetries: CoreCommandQueue.maxCommandRetries };
    if (exitState) {
      this.exitHandler = new DomStateHandler(exitState, undefined, coreTab, this.callsitePath, {
        flowCommand: this,
      });
    }
  }

  public nextChildSlot(key: string): number {
    const slot = this.childSlots.get(key) ?? 0;
    this.childSlots.set(key, slot + 1);
    return slot;
  }

  public prepareRetry(
    command: () => Promise<T>,
    exitState?: IDomState,
    options?: IFlowCommandOptions,
  ): void {
    this.retryNumber++;
    this.runCommandsFn = command;
    this.options = options ?? {};
    this.exitHandler = exitState
      ? new DomStateHandler(exitState, undefined, this.coreTab, this.callsitePath, {
          flowCommand: this,
        })
      : undefined;
  }

  async run(): Promise<T> {
    // if we have previously tried this and it's still valid, break out
    if (this.retryNumber > 0 && !!this.exitHandler && (await this.isComplete)) {
      return this.lastResult;
    }

    // Retry until isComplete is satisfied, or we have retried a max number of times
    const maxRetries = this.options.maxRetries ?? CoreCommandQueue.maxCommandRetries;
    let lastError: Error | undefined;
    for (let count = 0; count <= maxRetries; count += 1) {
      lastError = undefined;
      try {
        this.isRunning = true;
        this.isFlowStateChanged = false; // clear out any flow state changes
        this.childSlots.clear();
        if (count > 0) this.retryNumber++;
        this.setCommandState();
        this.lastResult = await this.runCommandsFn();

        if (await this.isComplete) return this.lastResult;

        if (this.isFlowStateChanged) continue;
        // if not complete, trigger flow handlers to retry (catch will trigger on its own)
        const { triggeredFlowHandler } = await this.coreTab.triggerFlowHandlers();
        const shouldRetry = triggeredFlowHandler !== undefined;
        if (!shouldRetry) {
          throw new Error(
            'The FlowCommand cannot be completed. The Exit State is not satisfied and no FlowHandlers were triggered.',
          );
        }
      } catch (error) {
        if (error instanceof CanceledPromiseError) throw error;

        lastError = error as Error;
        const shouldRetry = await this.coreTab.shouldRetryFlowHandlers(
          this.commandQueue.failedCommandFor(lastError),
          lastError,
        );
        if (!shouldRetry && !this.isFlowStateChanged) throw error;
      } finally {
        this.clearCommandState();
        this.isRunning = false;
      }
    }
    // out of retries: the documented behaviour is to throw (this used to resolve undefined)
    throw (
      lastError ??
      new Error(
        `The FlowCommand cannot be completed after ${maxRetries + 1} tries. The Exit State is not satisfied.`,
      )
    );
  }

  private clearCommandState(): void {
    if (this.parent) {
      this.parent.setCommandState();
      return;
    }
    this.commandQueue.shouldRetryCommands = true;
    this.commandQueue.setCommandMetadata({ flowCommandId: undefined, retryNumber: undefined });
  }

  private setCommandState(): void {
    this.commandQueue.shouldRetryCommands = false;
    this.commandQueue.setCommandMetadata({ flowCommandId: this.id, retryNumber: this.retryNumber });
  }
}
