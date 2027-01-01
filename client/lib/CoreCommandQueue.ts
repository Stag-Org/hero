import { AsyncLocalStorage } from 'async_hooks';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import SourceLoader from '@stag-org/commons/lib/SourceLoader';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import Log from '@stag-org/commons/lib/Logger';
import Queue from '@stag-org/commons/lib/Queue';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import DisconnectedError from '@stag-org/net/errors/DisconnectedError';
import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import { convertJsPathArgs } from './SetupAwaitedHandler';
import ICommandCounter from '../interfaces/ICommandCounter';
import CallsiteLocator from './CallsiteLocator';

const { log } = Log(module);

type IInterceptFn = (meta: ISessionMeta, command: string, ...args: any[]) => any;

/**
 * The command interceptor of the code running inside intercept(): commands from that code (and
 * anything it awaits) are intercepted, while commands the script sends meanwhile from elsewhere
 * go to Core as usual (#210).
 */
const interceptContext = new AsyncLocalStorage<{ internalState: object; fn: IInterceptFn }>();

// Only commands issued by the active recovery handler may run while its
// parent owns the serial queue. Tab and frame queues share this scope.
const recoveryContext = new AsyncLocalStorage<Queue>();

export default class CoreCommandQueue {
  public static maxCommandRetries = 3;

  public mode: ISessionCreateOptions['mode'];
  // undefined for the connection's own queue, which has no command counter
  public get lastCommandId(): number | undefined {
    return this.commandCounter?.lastCommandId;
  }

  public get lastCommand(): CoreCommandQueue['internalState']['lastCommand'] {
    return this.internalState.lastCommand;
  }

  public get commandMetadata(): Record<string, any> | undefined {
    return this.internalState.commandMetadata;
  }

  public get retryingCommand(): CoreCommandQueue['internalState']['retryingCommand'] {
    return this.internalState.retryingCommand;
  }

  public set retryingCommand(commandMeta: CoreCommandQueue['internalState']['retryingCommand']) {
    this.internalState.retryingCommand = commandMeta;
  }

  public get nextCommandId(): number | undefined {
    return this.commandCounter?.nextCommandId;
  }

  private static readonly failures = new WeakMap<
    Error,
    CoreCommandQueue['internalState']['lastCommand']
  >();
  public recordFailure(
    error: Error,
    command: CoreCommandQueue['internalState']['lastCommand'],
  ): void {
    if (error instanceof Error) CoreCommandQueue.failures.set(error, command);
  }
  public failedCommandFor(error: Error): CoreCommandQueue['internalState']['lastCommand'] {
    return CoreCommandQueue.failures.get(error);
  }

  public get shouldRetryCommands(): boolean {
    return this.internalState.shouldRetryCommands;
  }

  public set shouldRetryCommands(shouldRetry: boolean) {
    this.internalState.shouldRetryCommands = shouldRetry;
  }

  private readonly internalState: {
    queue: Queue;
    stoppedError?: Error;
    commandsToRecord: NonNullable<ICoreCommandRequestPayload['recordCommands']>;
    interceptQueue?: Queue;
    recoveryQueue?: Queue;
    generation: number;
    lastCommand?: Pick<
      ICoreCommandRequestPayload,
      'command' | 'commandId' | 'args' | 'callsite' | 'meta' | 'startTime'
    >;
    retryingCommand?: CoreCommandQueue['internalState']['lastCommand'];
    commandRetryHandlerFns: ((
      command: CoreCommandQueue['internalState']['lastCommand'],
      error: Error,
    ) => Promise<boolean>)[];
    commandMetadata?: Record<string, any>;
    isCheckingForRetry: boolean;
    shouldRetryCommands: boolean;
  };

  private readonly commandCounter: ICommandCounter | null;
  private readonly sessionMarker: string = '';
  // undefined for the connection's own queue
  private readonly meta?: ISessionMeta;
  private readonly connection: ConnectionToHeroCore;
  private flushOnTimeout?: NodeJS.Timeout;
  private flushes: Promise<any>[] = [];
  private callsiteLocator: CallsiteLocator;

  private get internalQueue(): Queue {
    return this.internalState.queue;
  }

  constructor(
    meta: (ISessionMeta & { sessionName?: string }) | null,
    connection: ConnectionToHeroCore,
    commandCounter: ICommandCounter | null,
    callsiteLocator: CallsiteLocator,
    internalState?: CoreCommandQueue['internalState'],
  ) {
    this.connection = connection;
    this.callsiteLocator = callsiteLocator;
    if (meta) {
      const markers = [
        ''.padEnd(50, '-'),
        `------${meta.sessionName ?? ''}`.padEnd(50, '-'),
        `------${meta.sessionId ?? ''}`.padEnd(50, '-'),
        ''.padEnd(50, '-'),
      ].join('\n');
      this.sessionMarker = `\n\n${markers}`;
      this.meta = { sessionId: meta.sessionId, tabId: meta.tabId, frameId: meta.frameId };
    }
    this.commandCounter = commandCounter;

    this.internalState = internalState ?? {
      queue: new Queue('CORE COMMANDS', 1),
      generation: 0,
      commandsToRecord: [],
      commandRetryHandlerFns: [],
      isCheckingForRetry: false,
      shouldRetryCommands: true,
    };
  }

  public setCommandMetadata(metadata: Record<string, any>): void {
    this.internalState.commandMetadata ??= {};
    Object.assign(this.internalState.commandMetadata, metadata);
  }

  public registerCommandRetryHandlerFn(
    handlerFn: CoreCommandQueue['internalState']['commandRetryHandlerFns'][0],
  ): void {
    this.internalState.commandRetryHandlerFns.push(handlerFn);
  }

  public async intercept<T>(
    interceptCommandFn: (meta: ISessionMeta, command: string, ...args: any[]) => any,
    runCommandsToInterceptFn: () => Promise<T>,
  ): Promise<T> {
    this.internalState.interceptQueue ??= new Queue();

    return await this.internalState.interceptQueue.run(() =>
      interceptContext.run(
        { internalState: this.internalState, fn: interceptCommandFn },
        runCommandsToInterceptFn,
      ),
    );
  }

  public record(command: { command: string; args: any[]; commandId?: number }): void {
    this.internalState.commandsToRecord.push({
      ...command,
      startTime: Date.now(),
    });
    if (this.internalState.commandsToRecord.length > 1000) {
      this.flushInBackground();
    } else if (!this.flushOnTimeout) {
      this.flushOnTimeout = setTimeout(() => this.flushInBackground(), 1e3).unref();
    }
  }

  private flushInBackground(): void {
    void this.flush().catch(error => {
      log.warn('Output flush failed', { error, sessionId: this.meta?.sessionId ?? null });
    });
  }

  public async flush(): Promise<void> {
    clearTimeout(this.flushOnTimeout);
    this.flushOnTimeout = undefined;
    if (!this.internalState.commandsToRecord.length) {
      await Promise.all(this.flushes);
      return;
    }
    const recordCommands = [...this.internalState.commandsToRecord];
    this.internalState.commandsToRecord.length = 0;

    const flush = this.connection.sendRequest({
      meta: this.meta,
      command: 'Session.flush',
      commandId: this.nextCommandId,
      startTime: Date.now(),
      args: [],
      recordCommands,
    });
    // Each request owns its cleanup, even if another request rejects first.
    const tracked = flush.finally(() => {
      const idx = this.flushes.indexOf(tracked);
      if (idx >= 0) void this.flushes.splice(idx, 1);
    });
    this.flushes.push(tracked);
    await Promise.all(this.flushes);
  }

  public async runOutOfBand<T>(command: string, ...args: any[]): Promise<T> {
    const commandId = this.nextCommandId;
    this.commandCounter?.emitter.emit('command', command, commandId, args);
    return await this.sendRequest({
      command,
      args,
      commandId,
      startTime: Date.now(),
      callsite: this.callsiteLocator.getCurrent(),
      ...(this.internalState.commandMetadata ?? {}),
    });
  }

  public run<T>(command: string, ...args: any[]): Promise<T> {
    clearTimeout(this.flushOnTimeout);
    this.flushOnTimeout = undefined;

    if (this.connection.disconnectAction) {
      throw new DisconnectedError(this.connection.transport.host);
    }
    if (this.internalState.stoppedError) return Promise.reject(this.internalState.stoppedError);
    for (const arg of args) {
      if (Array.isArray(arg)) {
        convertJsPathArgs(arg);
      }
    }

    const intercept = interceptContext.getStore();
    if (intercept && intercept.internalState === this.internalState) {
      // intercepting is only done on tab and frame queues, which have a meta
      const result = intercept.fn(this.meta!, command, ...args);
      if (result && result instanceof Error) {
        result.stack += `${this.sessionMarker}`;
        throw result;
      }
      return Promise.resolve(result as T);
    }
    const callsite = this.callsiteLocator.getCurrent();
    const commandId = this.nextCommandId;

    const commandPayload = {
      command,
      args,
      startTime: Date.now(),
      commandId,
      callsite,
      ...(this.internalState.commandMetadata ?? {}),
    };

    const state = this.internalState;
    const generation = state.generation;
    const recovery = state.recoveryQueue;
    const queue =
      recovery && recoveryContext.getStore() === recovery ? recovery : this.internalQueue;
    return queue
      .run<T>(async () => {
        const recordCommands = [...this.internalState.commandsToRecord];
        this.internalState.commandsToRecord.length = 0;

        this.internalState.lastCommand = {
          meta: this.meta,
          ...commandPayload,
        };

        this.commandCounter?.emitter.emit('command', command, commandId, args);

        try {
          return await this.sendRequest<T>({ ...commandPayload, recordCommands });
        } catch (error) {
          if (
            state.stoppedError ||
            queue !== this.internalQueue ||
            generation !== state.generation ||
            error instanceof DisconnectedError
          )
            throw error;
          state.retryingCommand = commandPayload;
          const nested = new Queue('RECOVERY COMMANDS');
          state.recoveryQueue = nested;
          try {
            return await recoveryContext.run(nested, () =>
              this.tryRetryCommand<T>(error as Error, commandPayload),
            );
          } finally {
            if (state.recoveryQueue === nested) state.recoveryQueue = undefined;
          }
        }
      })
      .catch(error => {
        this.recordFailure(error, commandPayload);
        this.decorateErrorStack(error, callsite);
        this.commandCounter?.emitter.emit('command-error', command, error);
        throw error;
      });
  }

  public reset(): void {
    this.internalState.generation += 1;
    this.internalState.recoveryQueue?.stop();
    this.internalState.recoveryQueue = undefined;
    this.internalState.stoppedError = undefined;
    this.internalQueue.reset();
  }

  public willStop(): void {
    this.internalQueue.willStop();
  }

  public stop(cancelError: CanceledPromiseError): void {
    this.internalState.stoppedError = cancelError;
    clearTimeout(this.flushOnTimeout);
    this.internalState.generation += 1;
    this.internalState.recoveryQueue?.stop(cancelError);
    this.internalState.recoveryQueue = undefined;
    this.internalQueue.stop(cancelError);
  }

  public createSharedQueue(meta: ISessionMeta & { sessionName?: string }): CoreCommandQueue {
    return new CoreCommandQueue(
      meta,
      this.connection,
      this.commandCounter,
      this.callsiteLocator,
      this.internalState,
    );
  }

  public appendTrace(error: Error, startingTrace: string): void {
    const marker = this.sessionMarker;
    const sessionLineDivider = (error.stack ?? '').split(marker);
    if (sessionLineDivider.length > 1) {
      error.stack = `${sessionLineDivider[0].trimEnd()}\n${startingTrace}${marker}`;
    } else {
      error.stack += `\n${startingTrace}`;
    }
  }

  public decorateErrorStack(error: Error, callsite?: ISourceCodeLocation[]): void {
    error.stack ??= '';
    if (!error.stack.includes(this.sessionMarker)) {
      error.stack += `${this.sessionMarker}`;
    }
    callsite ??= this.callsiteLocator.getCurrent();
    if (callsite?.length) {
      if (error.stack.includes(`\n\n  --->  `)) return;
      const sourceLine = callsite[0] && { ...callsite[0] };
      const codeLines: string[] = [];
      if (sourceLine) {
        try {
          for (let i = 0; i <= 5; i += 1) {
            const code = SourceLoader.getSource(sourceLine)?.code?.trim();
            if (!code) break;
            codeLines.push(code);
            if (code.includes(';')) break;
            sourceLine.line += 1;
            sourceLine.column = 1;
          }
        } catch (_) {
          // drown if we can't read the source code
        }
      }

      if (codeLines.length) {
        const code = codeLines.join('\n        ');
        if (code && !error.stack.includes(code)) {
          error.stack = `\n\n  --->  ${code}\n\n\n${error.stack}`;
        }
      }
    }
  }

  private async sendRequest<T>(
    payload: Omit<ICoreCommandRequestPayload, 'meta' | 'messageId' | 'sendTime'>,
  ): Promise<T> {
    if (this.connection.disconnectAction) {
      throw new DisconnectedError(this.connection.transport.host);
    }

    if (this.internalState.stoppedError && payload.command !== 'Session.close')
      throw this.internalState.stoppedError;
    return await this.connection.sendRequest({
      meta: this.meta,
      ...payload,
    });
  }

  private async tryRetryCommand<T>(
    error: Error,
    retryingCommand: CoreCommandQueue['internalState']['lastCommand'],
  ): Promise<T> {
    // don't retry within an existing "retry" run
    if (this.internalState.isCheckingForRetry || !this.shouldRetryCommands) throw error;

    const generation = this.internalState.generation;
    let lastError = error;
    for (let retryNumber = 1; retryNumber < CoreCommandQueue.maxCommandRetries; retryNumber += 1) {
      const shouldRetry = await this.shouldRetryCommand(retryingCommand, lastError);
      if (this.internalState.generation !== generation || !shouldRetry || !retryingCommand?.command)
        break;

      try {
        return await this.sendRequest<T>({
          ...retryingCommand,
          command: retryingCommand.command,
          retryNumber,
        });
      } catch (nestedError) {
        lastError = nestedError as Error;
      }
    }
    throw lastError;
  }

  private async shouldRetryCommand(
    command: CoreCommandQueue['internalState']['lastCommand'],
    error: Error,
  ): Promise<boolean> {
    for (const handler of this.internalState.commandRetryHandlerFns) {
      this.internalState.isCheckingForRetry = true;
      try {
        if (await handler(command, error)) {
          return true;
        }
      } finally {
        this.internalState.isCheckingForRetry = false;
      }
    }
    return false;
  }
}
