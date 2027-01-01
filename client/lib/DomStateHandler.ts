import { bindFunctions } from '@stag-org/commons/lib/utils';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import Timer from '@stag-org/commons/lib/Timer';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { IJsPath } from '@stag-org/js-path';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import IDomStateResult from '@stag-org/hero-interfaces/IDomStateResult';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import IDomState, { IStateAndAssertion } from '@stag-org/hero-interfaces/IDomState';
import IDomStateListenArgs, { IRawCommand } from '@stag-org/hero-interfaces/IDomStateListenArgs';
import DisconnectedError from '@stag-org/net/errors/DisconnectedError';
import IFlowCommand from '../interfaces/IFlowCommand';
import CoreTab from './CoreTab';

let counter = 0;
const frameLookup = 'FrameEnvironment.getChildFrameEnvironment';

const NullPropertyAccessRegex = /Cannot read property '.+' of (?:null|undefined)/;
const NullPropertyAccessRegexNode16 =
  /Cannot read properties of (?:null|undefined) \(reading '.+'\)/;

export default class DomStateHandler {
  readonly #coreTab: CoreTab;
  readonly #callsite: ISourceCodeLocation[];
  #jsPath!: IJsPath;
  #listener?: (result: IDomStateResult) => Promise<void>;
  #frameIds = new Map<string, number | undefined>();
  readonly #idBySerializedCommand = new Map<string, string>();
  #rawCommandsById: {
    [id: string]: IRawCommand;
  } = {};

  #waitingForResult: Resolvable<boolean> | null = null;
  #commandIdCounter = 0;
  // set by register() before the state listener can fire
  #onMatchFn!: (error: Error | undefined, didMatch?: boolean) => any;
  #revision = 0;
  #onlyRunCallbackOnMatch = false;
  #retryNumber = 0;
  #flowCommandId?: number;
  #flowHandlerId?: number;

  constructor(
    readonly domState: IDomState,
    readonly name: string | undefined,
    coreTab: CoreTab,
    callsitePath: ISourceCodeLocation[],
    scope?: {
      flowCommand?: IFlowCommand;
      flowHandlerId?: number;
    },
  ) {
    this.#coreTab = coreTab;
    this.#callsite = callsitePath;
    bindFunctions(this);
    if (scope?.flowCommand) {
      this.#flowCommandId = scope.flowCommand.id;
      this.#retryNumber = scope.flowCommand.retryNumber ?? 0;
    }
    this.#flowHandlerId = scope?.flowHandlerId;
  }

  async cancel(cancelPromise: CanceledPromiseError): Promise<void> {
    this.#waitingForResult?.reject(cancelPromise);
    await this.clear(false, cancelPromise);
  }

  async register(
    onMatchFn: (error: Error | undefined, didMatch?: boolean) => any,
    onlyRunCallbackOnMatch = false,
  ): Promise<void> {
    // first do a dry run of the assertions to gather all our raw commands to subscribe to
    this.#onlyRunCallbackOnMatch = onlyRunCallbackOnMatch;
    this.#onMatchFn = onMatchFn;
    const revision = ++this.#revision;
    await this.collectAssertionCommands();
    if (revision === this.#revision) await this.subscribe();
  }

  private async subscribe(): Promise<void> {
    const revision = ++this.#revision;
    this.#jsPath = ['dom-state', (counter += 1)];
    this.#listener = results => this.onStateChanged(results, revision);
    const listenArgs: IDomStateListenArgs = {
      commands: this.#rawCommandsById,
      callsite: JSON.stringify(this.#callsite),
      name: this.name,
      url: this.domState.url,
    };

    try {
      await this.#coreTab.addEventListener(this.#jsPath, 'dom-state', this.#listener, listenArgs, {
        retryNumber: this.#retryNumber,
        callsite: this.#callsite,
        flowCommandId: this.#flowCommandId,
        activeFlowHandlerId: this.#flowHandlerId,
      });
    } catch (error) {
      if (revision === this.#revision) this.#listener = undefined;
      throw error;
    }
  }

  async clear(result: boolean | undefined, error?: Error): Promise<void> {
    this.#revision += 1;
    const listener = this.#listener;
    if (!listener) return;
    this.#listener = undefined;
    await this.#coreTab.removeEventListener(
      this.#jsPath,
      'dom-state',
      listener,
      {
        didMatch: result,
        error,
      },
      {
        retryNumber: this.#retryNumber,
        callsite: this.#callsite,
        flowCommandId: this.#flowCommandId,
        activeFlowHandlerId: this.#flowHandlerId,
      },
    );
  }

  async check(isRetry = false): Promise<boolean> {
    if (isRetry) this.#retryNumber += 1;
    return await this.waitFor(30e3, true);
  }

  /** Resolves false when core disconnects while waiting. */
  async waitFor(timeoutMs = 30e3, once = false): Promise<boolean> {
    const timer = new Timer(timeoutMs ?? 30e3);
    let waitError: Error | undefined;
    let success: boolean | undefined;
    let removeDisconnect: (() => void) | undefined;

    try {
      const waitingForResult = new Resolvable<boolean>();
      this.#waitingForResult = waitingForResult;
      await this.register((error, result) => {
        if (error) waitingForResult.reject(error);
        else if (result || once) waitingForResult.resolve(!!result);
      });

      removeDisconnect = this.#coreTab.onDisconnect(() =>
        waitingForResult.reject(new DisconnectedError(), true),
      );
      success = await timer.waitForPromise(
        waitingForResult.promise,
        'Timeout waiting for DomState',
      );
      return success;
    } catch (error) {
      timer.clear();
      if (!once || !(error instanceof DisconnectedError)) {
        waitError = error as Error;
        throw error;
      }
      return false;
    } finally {
      removeDisconnect?.();
      timer.clear();
      this.#waitingForResult = null;
      await this.clear(success, waitError);
    }
  }

  private async onStateChanged(stateResult: IDomStateResult, revision: number): Promise<void> {
    if (revision !== this.#revision) return;
    let didResolve: boolean | undefined;
    let error: Error | undefined;
    try {
      // A child document's commands only become known once Core has returned
      // the frame identity. Rebuild on each change, dropping detached frames.
      for (const [id, frameId] of this.#frameIds) {
        const frame = stateResult[id];
        if (frame instanceof Error) throw frame;
        if (frame?.id === frameId) continue;
        await this.clear(undefined);
        if (this.#revision !== revision + 1) return;
        await this.collectAssertionCommands(stateResult);
        if (this.#revision === revision + 1) await this.subscribe();
        return;
      }
      // intercept commands with "pushed" state when commands "run"
      didResolve = await this.#coreTab.commandQueue.intercept(
        (meta: ISessionMeta, command, ...args) => {
          const id = this.#idBySerializedCommand.get(
            this.getCommandKey(meta.frameId, command, args),
          );
          return id ? stateResult[id] : undefined;
        },
        async () => {
          const filter = this.domState.url;
          if (filter !== undefined) {
            const url = await this.#coreTab.mainFrameEnvironment.getUrl();
            if (typeof filter === 'string' ? url !== filter : !new RegExp(filter).test(url))
              return false;
          }
          if ([...this.#frameIds.values()].includes(undefined)) return false;
          const assertionSets = await this.createAssertionSets();
          for (const [state, assertion] of assertionSets) {
            if (!(await this.isAssertionValid(state, assertion))) {
              return false;
            }
          }
          return true;
        },
      );
      if (revision !== this.#revision) return;
    } catch (err) {
      error = err as Error;
    }

    if (didResolve === false && this.#onlyRunCallbackOnMatch) return;

    await this.#onMatchFn(error, didResolve);
  }

  private async isAssertionValid<T>(
    state: Promise<T> | PromiseLike<T>,
    assertion: T | ((value: T) => boolean),
  ): Promise<boolean> {
    try {
      const stateResult = await state;
      if (stateResult instanceof Error) throw stateResult;

      if (assertion === undefined) {
        return !!stateResult;
      }

      if (typeof assertion === 'function') {
        const didPass = (assertion as Function)(stateResult);
        if (isPromise(didPass)) {
          throw new Error(`DomState Assertions can't return promises\n\n${assertion?.toString()}`);
        }
        return didPass === true;
      }

      return assertion === stateResult;
    } catch (err) {
      const message = String(err);
      if (NullPropertyAccessRegex.test(message) || NullPropertyAccessRegexNode16.test(message)) {
        return false;
      }
      throw err;
    }
  }

  private async createAssertionSets(): Promise<IStateAndAssertion<any>[]> {
    const assertionSets: IStateAndAssertion<any>[] = [];

    const declaration = this.domState.all((statePromise, assertion) => {
      assertionSets.push([Promise.resolve(statePromise).catch(err => err), assertion]);
    });

    if (isPromise(declaration)) throw new Error('DomState definitions must be synchronous');

    // wait for all to complete
    for (const assertion of assertionSets) {
      await assertion[0];
    }

    return assertionSets;
  }

  private async collectAssertionCommands(results: IDomStateResult = {}): Promise<void> {
    const previous = new Map(this.#idBySerializedCommand);
    this.#idBySerializedCommand.clear();
    this.#rawCommandsById = {};
    this.#frameIds.clear();
    // run first pass where we just collect all the commands
    // we're going to get periodic updates that we're going to intercept as mock results

    await this.#coreTab.commandQueue.intercept(
      (meta, command, ...args) => {
        const record = [meta.frameId, command, args] as IRawCommand;
        // see if already logged
        const serialized = this.getCommandKey(meta.frameId, command, args);
        let id = this.#idBySerializedCommand.get(serialized);
        if (!id) {
          id = previous.get(serialized) ?? `${++this.#commandIdCounter}-${command}`;
          // In-process listeners can normalize filters in place. Keep those writes
          // separate from the arguments reused when replaying the assertion.
          this.#rawCommandsById[id] = [
            record[0],
            command,
            TypeSerializer.revive(TypeSerializer.replace(args)),
          ];
          this.#idBySerializedCommand.set(serialized, id);
        }
        if (command === frameLookup) {
          this.#frameIds.set(id, results[id]?.id);
          return results[id];
        }
      },
      async () => {
        const runCommands: Promise<any>[] = [];
        if (this.domState.url !== undefined)
          runCommands.push(this.#coreTab.mainFrameEnvironment.getUrl());
        // trigger a run so we can see commands that get triggered
        const result = this.domState.all(statePromise => {
          runCommands.push(Promise.resolve(statePromise).catch(() => null));
        });
        if (isPromise(result))
          throw new Error(
            'DomState all(assert) returns a Promise. Each state function must have synchronous assertions.',
          );
        await Promise.all(runCommands);
      },
    );

    for (const [, command] of Object.values(this.#rawCommandsById)) {
      if (command.includes('.waitFor'))
        throw new Error(
          `"${command}" can't be used inside a State assertion block. Use an equivalent function that checks current state - eg, waitForState(PaintingStable) -> isPaintingStable`,
        );
    }
  }

  private getCommandKey(frameId: number | undefined, command: string, args: any[]): string {
    // A tab command has no frame ID. The serializer distinguishes undefined from null.
    return TypeSerializer.stringify([frameId ?? null, command, args]);
  }
}

function isPromise(value: any): boolean {
  if (typeof value?.then !== 'function') return false;
  // Report the invalid declaration synchronously, even if its promise later rejects.
  void Promise.resolve(value).catch(() => null);
  return true;
}
