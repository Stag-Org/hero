import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import { createPromise } from '@stag-org/commons/lib/utils';
import { IWorker, IWorkerEvents } from '@stag-org/unblocked-specification/agent/browser/IWorker';
import { IBrowserContextHooks } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import Protocol from 'devtools-protocol';
import BrowserContext from './BrowserContext';
import ConsoleMessage from './ConsoleMessage';
import DevtoolsSession from './DevtoolsSession';
import NetworkManager from './NetworkManager';
import TargetInfo = Protocol.Target.TargetInfo;

export class Worker extends TypedEventEmitter<IWorkerEvents> implements IWorker {
  public readonly browserContext: BrowserContext;
  public isReady: Promise<Error | null>;
  public get isInitializationSent(): Promise<void> {
    return this.initializationSent.promise;
  }

  public hasLoadedResponse = false;
  public readonly devtoolsSession: DevtoolsSession;

  protected readonly logger: IBoundLog;

  private readonly initializationSent = createPromise<void>();
  private readonly networkManager: NetworkManager;
  private readonly targetInfo: TargetInfo;
  // false when Chrome attached to the worker after it had started, so its script may have run before emulation
  private readonly waitingForDebugger: boolean;

  private readonly events = new EventSubscriber();

  public get id(): string {
    return this.targetInfo.targetId;
  }

  public get url(): string {
    return this.targetInfo.url;
  }

  public get type(): IWorker['type'] {
    return this.targetInfo.type as IWorker['type'];
  }

  constructor(
    browserContext: BrowserContext,
    parentNetworkManager: NetworkManager,
    devtoolsSession: DevtoolsSession,
    logger: IBoundLog,
    targetInfo: TargetInfo,
    waitingForDebugger = true,
  ) {
    super();
    this.targetInfo = targetInfo;
    this.waitingForDebugger = waitingForDebugger;
    this.devtoolsSession = devtoolsSession;
    this.browserContext = browserContext;
    this.logger = logger.createChild(module, {
      workerTargetId: this.id,
      workerType: this.type,
    });
    this.networkManager = new NetworkManager(
      devtoolsSession,
      this.logger,
      browserContext.proxy,
      browserContext.secretKey,
    );
    const session = this.devtoolsSession;
    this.events.on(session, 'Inspector.targetReloadedAfterCrash', () => {
      return this.initialize(parentNetworkManager);
    });
    this.events.once(session, 'disconnected', this.emit.bind(this, 'close'));
    this.isReady = this.initialize(parentNetworkManager).catch(err => err);
  }

  initialize(pageNetworkManager: NetworkManager): Promise<void> {
    const { hooks } = this.browserContext;
    const result = Promise.all([
      this.networkManager.initializeFromParent(pageNetworkManager).catch(err => {
        // web workers can use parent network
        if (err.message.includes(`'Fetch.enable' wasn't found`)) return;
        throw err;
      }),
      this.type === 'shared_worker'
        ? this.devtoolsSession.send('Network.setCacheDisabled', { cacheDisabled: true })
        : null,
      this.initializeEmulation(hooks as IBrowserContextHooks),
    ]);

    setImmediate(() => this.initializationSent.resolve());
    return result.then(() => undefined);
  }

  async evaluate<T>(expression: string, isInitializationScript = false): Promise<T> {
    if (!isInitializationScript) await this.isReady;
    const result = await this.devtoolsSession.send('Runtime.evaluate', {
      expression,
      // To be able to use awaitPromise the event loop must be running, which is not the
      // case during our initialization script: the worker is still waiting for the debugger.
      awaitPromise: !isInitializationScript,
      // contextId,
      returnByValue: true,
    });

    if (result.exceptionDetails) {
      throw ConsoleMessage.exceptionToError(result.exceptionDetails);
    }

    const remote = result.result;
    if (remote.objectId) this.devtoolsSession.disposeRemoteObject(remote);
    return remote.value as T;
  }

  close(): void {
    this.devtoolsSession.send('Target.closeTarget', { targetId: this.id }).catch(() => undefined);
    this.networkManager.close();
    this.cancelPendingEvents('Worker closing', ['close']);
    this.events.close();
  }

  toJSON(): unknown {
    return {
      id: this.id,
      url: this.url,
      type: this.type,
    };
  }

  private async initializeEmulation(hooks: IBrowserContextHooks): Promise<void> {
    if (!hooks.onNewWorker) {
      await this.devtoolsSession.send('Runtime.runIfWaitingForDebugger');
      return;
    }

    // The worker was created paused (waitForDebuggerOnStart), so it runs no script until
    // Runtime.runIfWaitingForDebugger. Chrome handles a session's commands in order, so the
    // emulator's Runtime.evaluate runs before the worker's first line, without the Debugger domain
    // (no breakpoint a page could time). Shared workers on Chrome before 158 are the exception (see
    // needsLineZeroBreakpoint).
    if (!this.waitingForDebugger && !this.url.startsWith('blob:')) {
      this.logger.warn('Worker.emulationMayBeLate', {
        url: this.url,
        reason: 'The worker was already running when Hero attached to it.',
      });
    }

    try {
      const emulationPromises = [hooks.onNewWorker(this)];
      const holdWithBreakpoint = this.needsLineZeroBreakpoint();
      if (holdWithBreakpoint) {
        emulationPromises.push(
          this.devtoolsSession.send('Debugger.enable'),
          this.devtoolsSession.send('Debugger.setBreakpointByUrl', {
            lineNumber: 0,
            url: this.url,
          }),
        );
      }

      // Service worker will lock up without this! This happens because of deadlock in chromium
      // where debugger is waiting for worker to be created but this only happens after runIfWaitingForDebugger.
      // The commands queued before it still run first.
      // https://issues.chromium.org/issues/40830027, https://issues.chromium.org/issues/40811832
      if (this.type === 'service_worker') {
        emulationPromises.push(this.devtoolsSession.send('Runtime.runIfWaitingForDebugger'));
      }

      await Promise.all(emulationPromises);
      await this.resumeAfterEmulation(holdWithBreakpoint);
    } catch (error) {
      if (error instanceof CanceledPromiseError) return;
      await this.resumeAfterEmulation(this.needsLineZeroBreakpoint()).catch(() => null);
      this.logger.warn('Emulator.onNewWorkerError', {
        url: this.url,
        error,
      });
      throw error;
    }
  }

  // Before Chrome 158, a shared worker could start its script before the commands Hero queued while
  // it waited for the debugger (seen on Chrome 130 and 135), so only a line-0 breakpoint holds it.
  // Chrome 158 runs the queued commands first, so newer Chrome needs no Debugger domain.
  private needsLineZeroBreakpoint(): boolean {
    if (this.type !== 'shared_worker' || this.url.startsWith('blob:')) return false;
    const majorVersion = this.browserContext.browser.majorVersion;
    return majorVersion > 0 && majorVersion < 158;
  }

  private async resumeAfterEmulation(withBreakpoint: boolean): Promise<void> {
    await Promise.all([
      withBreakpoint ? this.devtoolsSession.send('Debugger.disable') : null,
      this.devtoolsSession.send('Runtime.runIfWaitingForDebugger'),
    ]);
  }
}
