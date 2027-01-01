import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import Log from '@stag-org/commons/lib/Logger';
import Session from './Session';
import Tab from './Tab';
import { ICommandableTarget } from './CommandRunner';

const { log } = Log(module);
type AsyncFunc = (...args: any[]) => Promise<any>;

export default class CommandRecorder {
  public readonly fnNames = new Set<string>();
  private readonly fnMap = new Map<string, AsyncFunc>();
  private logger: IBoundLog;
  private isClosed = false;
  private pendingClose?: (result: unknown) => void;
  // both null after cleanup
  private owner: ICommandableTarget | null;
  private session: Session | null;

  constructor(
    owner: ICommandableTarget,
    session: Session,
    readonly tabId: number | undefined,
    readonly frameId: number | undefined,
    fns: AsyncFunc[],
  ) {
    this.owner = owner;
    this.session = session;
    const methods = owner as unknown as Record<string, AsyncFunc>;
    for (const fn of fns) {
      // used for bypassing recording
      methods[`___${fn.name}`] = fn.bind(owner);
      this.fnMap.set(fn.name, fn.bind(owner));
      methods[fn.name] = this.runCommandFn.bind(this, fn.name);
      this.fnNames.add(fn.name);
    }
    this.logger = log.createChild(module, {
      tabId,
      sessionId: session.id,
      frameId,
    });
  }

  // A terminal session close releases the database before the wrapped method returns.
  public finishSessionClose(error?: unknown): void {
    this.pendingClose?.(error);
  }

  public cleanup(): void {
    this.isClosed = true;
    this.session = null;
    this.owner = null;
    this.fnMap.clear();
  }

  // resolves undefined once the recorder is cleaned up
  private async runCommandFn<T>(functionName: string, ...args: any[]): Promise<T | undefined> {
    if (this.isClosed) return;
    const commandFn = this.fnMap.get(functionName);
    if (!this.fnNames.has(functionName) || !commandFn)
      throw new Error(`Unsupported function requested ${functionName}`);

    const { session, owner } = this;
    if (session === null || owner === null) return;
    const commands = session.commands;
    // retrieve before any async loop deferrals
    const meta = commands.presetMeta;
    session.commands.presetMeta = null;

    const shouldWait =
      !owner.shouldWaitForCommandLock || owner.shouldWaitForCommandLock(functionName);
    if (shouldWait) await commands.waitForCommandLock();

    let tabId = this.tabId;
    const frameId = this.frameId;

    if (!tabId && args.length && args[0] instanceof Tab) {
      tabId = args[0].id;
    }

    const tab = tabId ? session.getTab(tabId) : undefined;
    const frame =
      tab?.getFrameEnvironment(frameId) ?? session.getLastActiveTab()?.mainFrameEnvironment;

    const commandMeta = commands.create(
      tabId,
      frameId,
      frame?.navigations?.top?.id,
      functionName,
      args,
      meta,
    );

    commands.willRunCommand(commandMeta);
    tab?.willRunCommand(commandMeta);

    const id = this.logger.info('Command.run', commandMeta);

    let finished = false;
    const finish = (value: unknown): void => {
      if (finished) return;
      finished = true;
      if (this.pendingClose === finish) this.pendingClose = undefined;
      const mainFrame = frame ?? (tab ?? session.getLastActiveTab())?.mainFrameEnvironment;
      commands.onFinished(commandMeta, value, mainFrame?.navigations?.top?.id);
    };
    if (owner === session && functionName === 'close') this.pendingClose ??= finish;
    let result: T | Error | undefined;
    try {
      commands.onStart(commandMeta, Date.now());

      const value: T = await commandFn.call(owner, ...args);
      result = value;
      return value;
    } catch (err) {
      result = err as Error;
      throw err;
    } finally {
      finish(result);
      this.logger.stats('Command.done', { id: commandMeta.id, result, parentLogId: id });
    }
  }
}
