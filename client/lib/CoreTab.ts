import IGotoOptions from '@stag-org/hero-interfaces/IGotoOptions';
import { IChallengeResult } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import IDetachedResource from '@stag-org/hero-interfaces/IDetachedResource';
import ISessionMeta, { ITabSessionMeta } from '@stag-org/hero-interfaces/ISessionMeta';
import { IJsPath } from '@stag-org/js-path';
import IWaitForResourceOptions from '@stag-org/hero-interfaces/IWaitForResourceOptions';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import IConfigureSessionOptions from '@stag-org/hero-interfaces/IConfigureSessionOptions';
import IWaitForOptions from '@stag-org/hero-interfaces/IWaitForOptions';
import IScreenshotOptions from '@stag-org/unblocked-specification/agent/browser/IScreenshotOptions';
import IFrameMeta from '@stag-org/hero-interfaces/IFrameMeta';
import TimeoutError from '@stag-org/commons/interfaces/TimeoutError';
import IFileChooserPrompt from '@stag-org/unblocked-specification/agent/browser/IFileChooserPrompt';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import IDomState, { IDomStateAllFn } from '@stag-org/hero-interfaces/IDomState';
import IResourceFilterProperties from '@stag-org/hero-interfaces/IResourceFilterProperties';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import CoreCommandQueue from './CoreCommandQueue';
import CoreEventHeap from './CoreEventHeap';
import IWaitForResourceFilter from '../interfaces/IWaitForResourceFilter';
import { createResource } from './Resource';
import IJsPathEventTarget from '../interfaces/IJsPathEventTarget';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import CoreFrameEnvironment from './CoreFrameEnvironment';
import { createDialog } from './Dialog';
import CoreSession from './CoreSession';
import ICommandCounter from '../interfaces/ICommandCounter';
import IFlowHandler from '../interfaces/IFlowHandler';
import DomStateHandler from './DomStateHandler';
import DomState from './DomState';
import FlowCommands from './FlowCommands';

export default class CoreTab implements IJsPathEventTarget {
  private static waitForStateCommandPlaceholder = 'waitForState';

  public tabId: number;
  public sessionId: string;
  public commandQueue: CoreCommandQueue;
  public eventHeap: CoreEventHeap;
  public readonly coreSession: CoreSession;
  public get mainFrameEnvironment(): CoreFrameEnvironment {
    // created in the constructor and never removed
    return this.frameEnvironmentsById.get(this.mainFrameId)!;
  }

  public frameEnvironmentsById = new Map<number, CoreFrameEnvironment>();
  protected readonly meta: ISessionMeta & { sessionName?: string; tabId: number };
  private readonly flowCommands = new FlowCommands(this);
  private handlingFlow = false;
  private readonly flowHandlers: IFlowHandler[] = [];
  private readonly connection: ConnectionToHeroCore;
  private readonly mainFrameId: number;

  constructor(
    meta: ITabSessionMeta & { sessionName?: string },
    connection: ConnectionToHeroCore,
    coreSession: CoreSession,
  ) {
    const { tabId, sessionId, frameId, sessionName } = meta;
    this.tabId = tabId;
    this.sessionId = sessionId;
    this.mainFrameId = frameId;
    this.meta = {
      sessionId,
      tabId,
      sessionName,
    };
    this.connection = connection;
    this.commandQueue = new CoreCommandQueue(
      this.meta,
      connection,
      coreSession as ICommandCounter,
      coreSession.callsiteLocator,
    );
    this.commandQueue.registerCommandRetryHandlerFn(this.shouldRetryFlowHandlers.bind(this));
    this.coreSession = coreSession;
    this.eventHeap = new CoreEventHeap(
      this.meta,
      connection,
      coreSession as ICommandCounter,
      coreSession.callsiteLocator,
    );
    this.frameEnvironmentsById.set(frameId, new CoreFrameEnvironment(this, meta));

    const resolvedThis = Promise.resolve(this);
    this.eventHeap.registerEventInterceptors({
      resource: createResource.bind(null, resolvedThis),
      dialog: createDialog.bind(null, resolvedThis),
    });
  }

  public async waitForState(
    state: IDomState | DomState | IDomStateAllFn,
    options: Pick<IWaitForOptions, 'timeoutMs'> = { timeoutMs: 30e3 },
    sourceCode?: { callstack: string; callsitePath: ISourceCodeLocation[] },
  ): Promise<void> {
    const callstack = sourceCode?.callstack ?? new Error().stack!.slice(8);
    const callsitePath = sourceCode?.callsitePath ?? this.coreSession.callsiteLocator.getCurrent();
    if (typeof state === 'function') {
      state = { all: state };
    }
    const handler = new DomStateHandler(state, undefined, this, callsitePath, {
      flowCommand: this.flowCommands.runningFlowCommand,
    });
    try {
      await handler.waitFor(options.timeoutMs);
    } catch (thrown) {
      const error = thrown as Error;
      if (!error.stack?.includes(callstack)) error.stack += `\n${callstack}`;
      this.commandQueue.decorateErrorStack(error, callsitePath);
      if (!(error instanceof TimeoutError)) throw error;

      // Retry state after each flow handler, but do not retry the timeout
      for (let i = 0; i < CoreCommandQueue.maxCommandRetries; i += 1) {
        this.commandQueue.retryingCommand = {
          command: CoreTab.waitForStateCommandPlaceholder,
          retryNumber: i,
        } as any;

        this.commandQueue.recordFailure(error, this.commandQueue.retryingCommand);
        const { triggeredFlowHandler } = await this.triggerFlowHandlers();
        if (!triggeredFlowHandler) break;

        if (this.flowCommands.isRunning) throw error;

        const didPass = await handler.check(true);
        if (didPass) return;
      }

      throw error;
    }
  }

  public async validateState(
    state: IDomState | DomState | IDomStateAllFn,
    callsitePath: ISourceCodeLocation[],
  ): Promise<boolean> {
    if (typeof state === 'function') {
      state = { all: state };
    }
    const handler = new DomStateHandler(state, undefined, this, callsitePath);
    return await handler.check();
  }

  public async registerFlowHandler(
    name: string,
    state: IDomState | DomState | IDomStateAllFn,
    handlerFn: (error?: Error) => Promise<any>,
    callsitePath: ISourceCodeLocation[],
  ): Promise<void> {
    const id = this.flowHandlers.length + 1;
    if (typeof state === 'function') {
      state = { all: state };
    }
    this.flowHandlers.push({ id, name, state, callsitePath, handlerFn });
    await this.commandQueue.runOutOfBand('Tab.registerFlowHandler', name, id, callsitePath);
  }

  public async runFlowCommand<T>(
    commandFn: () => Promise<T>,
    exitState: IDomState | DomState | IDomStateAllFn | undefined,
    callsitePath: ISourceCodeLocation[],
    options?: IFlowCommandOptions,
  ): Promise<T> {
    if (typeof exitState === 'function') {
      exitState = { all: exitState };
    }
    const startStack = new Error('').stack!.slice(8);
    const flowCommand = await this.flowCommands.create(commandFn, exitState, callsitePath, options);

    try {
      return await flowCommand.run();
    } catch (thrown) {
      const error = thrown as Error;
      const startingTrace = `${'------FLOW COMMAND'.padEnd(50, '-')}\n${startStack}`;
      if (!error.stack?.includes(startStack.split(/\r?\n/g).pop() ?? '')) {
        this.commandQueue.appendTrace(error, startingTrace);
      }
      throw error;
    }
  }

  public async shouldRetryFlowHandlers(
    command: CoreCommandQueue['internalState']['lastCommand'],
    error: Error,
  ): Promise<boolean> {
    if (error instanceof CanceledPromiseError) return false;
    if (
      // NOTE: waitForState is also handled in it's own fn
      command?.command === 'FrameEnvironment.execJsPath' ||
      command?.command === 'FrameEnvironment.interact' ||
      command?.command === CoreTab.waitForStateCommandPlaceholder
    ) {
      const { triggeredFlowHandler } = await this.triggerFlowHandlers();
      return triggeredFlowHandler !== undefined;
    }
    return false;
  }

  public async triggerFlowHandlers(): Promise<{
    triggeredFlowHandler?: IFlowHandler;
    matchedFlowHandlers: IFlowHandler[];
  }> {
    if (this.handlingFlow) return { matchedFlowHandlers: [] };
    this.handlingFlow = true;
    try {
      return await this.checkAndRunFlowHandlers();
    } finally {
      this.handlingFlow = false;
    }
  }

  private async checkAndRunFlowHandlers(): Promise<{
    triggeredFlowHandler?: IFlowHandler;
    matchedFlowHandlers: IFlowHandler[];
  }> {
    const matchingStates: IFlowHandler[] = [];
    await Promise.all(
      this.flowHandlers.map(async flowHandler => {
        const handler = new DomStateHandler(
          flowHandler.state,
          undefined,
          this,
          flowHandler.callsitePath,
          { flowHandlerId: flowHandler.id },
        );
        try {
          if (await handler.check()) {
            matchingStates.push(flowHandler);
          }
        } catch (err) {
          await flowHandler.handlerFn(err as Error);
        }
      }),
    );
    matchingStates.sort((a, b) => this.flowHandlers.indexOf(a) - this.flowHandlers.indexOf(b));
    if (!matchingStates.length) return { matchedFlowHandlers: matchingStates };

    try {
      const flowHandler = matchingStates[0];
      this.flowCommands.didRunFlowHandlers();
      this.commandQueue.setCommandMetadata({ activeFlowHandlerId: flowHandler.id });
      await flowHandler.handlerFn();
      return { triggeredFlowHandler: flowHandler, matchedFlowHandlers: matchingStates };
    } finally {
      this.commandQueue.setCommandMetadata({ activeFlowHandlerId: undefined });
    }
  }

  public async getCoreFrameEnvironments(): Promise<CoreFrameEnvironment[]> {
    const frameMetas = await this.commandQueue.run<IFrameMeta[]>('Tab.getFrameEnvironments');
    const live = new Set(frameMetas.map(x => x.id));
    for (const id of this.frameEnvironmentsById.keys()) {
      if (!live.has(id)) this.frameEnvironmentsById.delete(id);
    }
    for (const frameMeta of frameMetas) {
      this.getCoreFrameForMeta(frameMeta);
    }
    return [...this.frameEnvironmentsById.values()];
  }

  public getCoreFrameForMeta(frameMeta: IFrameMeta): CoreFrameEnvironment {
    let frameEnvironment = this.frameEnvironmentsById.get(frameMeta.id);
    if (!frameEnvironment) {
      const meta = { ...this.meta, frameId: frameMeta.id };
      frameEnvironment = new CoreFrameEnvironment(this, meta, frameMeta.parentFrameId);
      this.frameEnvironmentsById.set(frameMeta.id, frameEnvironment);
    }
    return frameEnvironment;
  }

  public async getResourceProperty<T = any>(id: number, propertyPath: string): Promise<T> {
    return await this.commandQueue.runOutOfBand('Tab.getResourceProperty', id, propertyPath);
  }

  public async configure(options: IConfigureSessionOptions): Promise<void> {
    await this.commandQueue.run('Tab.configure', options);
  }

  public async detachResource(
    name: string | undefined,
    resourceId: number,
  ): Promise<IDetachedResource> {
    return await this.commandQueue.run('Tab.detachResource', name, resourceId, Date.now());
  }

  public async goto(href: string, options?: IGotoOptions): Promise<IResourceMeta> {
    return await this.commandQueue.run('Tab.goto', href, options);
  }

  public async waitForChallenge(options?: {
    timeoutMs?: number;
  }): Promise<IChallengeResult | null> {
    return await this.commandQueue.run('Tab.waitForChallenge', options);
  }

  public async getChallenges(): Promise<IChallengeResult[]> {
    return await this.commandQueue.run('Tab.getChallenges');
  }

  public async goBack(options?: { timeoutMs?: number }): Promise<string> {
    return await this.commandQueue.run('Tab.goBack', options);
  }

  public async goForward(options?: { timeoutMs?: number }): Promise<string> {
    return await this.commandQueue.run('Tab.goForward', options);
  }

  public async findResource(
    filter: IResourceFilterProperties,
    options?: { sinceCommandId?: number },
  ): Promise<IResourceMeta> {
    return await this.commandQueue.run('Tab.findResource', filter, options);
  }

  public async findResources(
    filter: IResourceFilterProperties,
    options?: { sinceCommandId?: number },
  ): Promise<IResourceMeta[]> {
    return await this.commandQueue.run('Tab.findResources', filter, options);
  }

  public async reload(options?: { timeoutMs?: number }): Promise<IResourceMeta> {
    return await this.commandQueue.run('Tab.reload', options);
  }

  public async exportUserProfile(): Promise<IUserProfile> {
    return await this.commandQueue.run('Session.exportUserProfile');
  }

  public async takeScreenshot(options?: IScreenshotOptions): Promise<Buffer> {
    return await this.commandQueue.run('Tab.takeScreenshot', options);
  }

  public async waitForFileChooser(options?: IWaitForOptions): Promise<IFileChooserPrompt> {
    const prompt = await this.commandQueue.run<IFileChooserPrompt>(
      'Tab.waitForFileChooser',
      options,
    );
    if (!this.frameEnvironmentsById.has(prompt.frameId)) await this.getCoreFrameEnvironments();
    return prompt;
  }

  public async waitForResources(
    filter: Pick<IWaitForResourceFilter, 'url' | 'type'>,
    opts: IWaitForResourceOptions,
  ): Promise<IResourceMeta[]> {
    return await this.commandQueue.run('Tab.waitForResources', filter, opts);
  }

  public async waitForMillis(millis: number): Promise<void> {
    await this.commandQueue.run('Tab.waitForMillis', millis);
  }

  public async waitForNewTab(opts?: IWaitForOptions): Promise<CoreTab> {
    const sessionMeta = await this.commandQueue.run<ITabSessionMeta>('Tab.waitForNewTab', opts);
    return this.coreSession.addTab(sessionMeta);
  }

  public async focusTab(): Promise<void> {
    await this.commandQueue.run('Tab.focus');
  }

  public async dismissDialog(accept: boolean, promptText?: string): Promise<void> {
    await this.commandQueue.runOutOfBand('Tab.dismissDialog', accept, promptText);
  }

  public onDisconnect(listener: () => void): () => void {
    this.connection.on('disconnected', listener);
    if (this.connection.disconnectAction) listener();
    return () => this.connection.off('disconnected', listener);
  }

  public async addEventListener(
    jsPath: IJsPath | null | undefined,
    eventType: string,
    listenerFn: (...args: any[]) => void,
    options?: any,
    extras?: Partial<ICoreCommandRequestPayload>,
  ): Promise<void> {
    if (this.commandQueue.commandMetadata) {
      const provided = Object.fromEntries(
        Object.entries(extras ?? {}).filter(([, v]) => v !== undefined),
      );
      extras = { ...this.commandQueue.commandMetadata, ...provided };
    }
    await this.eventHeap.addListener(jsPath, eventType, listenerFn, options, extras);
  }

  public async removeEventListener(
    jsPath: IJsPath | null | undefined,
    eventType: string,
    listenerFn: (...args: any[]) => void,
    options?: any,
    extras?: Partial<ICoreCommandRequestPayload>,
  ): Promise<void> {
    if (this.commandQueue.commandMetadata) {
      extras ??= {};
      Object.assign(extras, this.commandQueue.commandMetadata);
    }

    await this.eventHeap.removeListener(jsPath, eventType, listenerFn, options, extras);
  }

  public async flush(): Promise<void> {
    for (const frame of this.frameEnvironmentsById.values()) {
      await frame.commandQueue.flush();
    }
    await this.commandQueue.flush();
  }

  public async close(): Promise<void> {
    await this.flush();
    await this.commandQueue.run('Tab.close');
    const session = this.connection.getSession(this.sessionId);
    session?.removeTab(this);
  }
}
