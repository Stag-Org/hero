import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import TypedEventEmitter from '@stag-org/commons/lib/TypedEventEmitter';
import { IConsoleEvents } from '@stag-org/unblocked-specification/agent/browser/IConsole';
import DevtoolsSession from './DevtoolsSession';
import type Frame from './Frame';
import { ISOLATED_WORLD } from './FramesManager';

// biome-ignore lint/correctness/noUnusedVariables: named in the text of the function the page runs
const SCRIPT_PLACEHOLDER = '';

/**
 * Carries callbacks from scripts in the agent's isolated world to the agent over a DevTools binding (#41).
 *
 * Hero used to send them as console.debug messages, which needs the Console domain switched on, a registration
 * request to http://hero.localhost from the page, and a secret key in every message. Now each isolated world gets a
 * binding (Runtime.addBinding scoped to its execution context id), which raises Runtime.bindingCalled on the devtools
 * session without the Runtime domain switched on. The binding exists only in the isolated world, so page code can't
 * see or call it.
 *
 * A binding can only be added once a document's isolated world exists, after its new-document scripts started, so
 * calls made before then wait in a queue that is flushed when the binding is added.
 */
export default class IsolatedCallbacks extends TypedEventEmitter<IConsoleEvents> {
  public readonly bindingName: string;
  public readonly queueName: string;
  private readonly frameIdByContext = new Map<DevtoolsSession, Map<number, string>>();
  private readonly installsByFrame = new WeakMap<Frame, Promise<void>>();

  constructor(private readonly logger: IBoundLog) {
    super();
    const random = (): string => Math.random().toString(36).slice(2, 10);
    this.bindingName = `__ulx_cb_${random()}`;
    this.queueName = `__ulx_cbq_${random()}`;
  }

  public forgetSession(devtoolsSession: DevtoolsSession): void {
    this.frameIdByContext.delete(devtoolsSession);
  }

  public injectCallbackIntoScript(script: string): string {
    const scriptFn = isolatedCallbackWrapper
      .toString()
      .replaceAll('BINDING_NAME', JSON.stringify(this.bindingName))
      .replaceAll('QUEUE_NAME', JSON.stringify(this.queueName))
      // Use function otherwise replace will try todo some magic
      .replace('SCRIPT_PLACEHOLDER', () => script);
    return `(${scriptFn})();`;
  }

  /**
   * Adds the binding to the frame's current isolated world (once per world) and delivers any queued calls.
   */
  public install(frame: Frame): Promise<void> {
    const previous = this.installsByFrame.get(frame) ?? Promise.resolve();
    const install = previous.catch(() => null).then(() => this.runInstall(frame));
    this.installsByFrame.set(frame, install);
    return install;
  }

  public onBindingCalled(
    devtoolsSession: DevtoolsSession,
    event: { name: string; payload: string; executionContextId: number },
  ): void {
    if (event.name !== this.bindingName) return;
    const frameId = this.frameIdByContext.get(devtoolsSession)?.get(event.executionContextId);
    if (!frameId) return;
    let data: { name: string; payload: any };
    try {
      data = JSON.parse(event.payload);
    } catch {
      return;
    }
    this.emit('callback-received', { id: frameId, name: data.name, payload: data.payload });
  }

  private async runInstall(frame: Frame): Promise<void> {
    const devtoolsSession = frame.devtoolsSession;
    if (!devtoolsSession?.isConnected()) return;
    try {
      const { executionContextId } = await devtoolsSession.send('Page.createIsolatedWorld', {
        frameId: frame.id,
        worldName: ISOLATED_WORLD,
        // param is misspelled in protocol
        grantUniveralAccess: true,
      });
      let frameIds = this.frameIdByContext.get(devtoolsSession);
      if (!frameIds) {
        frameIds = new Map();
        this.frameIdByContext.set(devtoolsSession, frameIds);
      }
      // A new renderer process can reuse the previous one's context id, and an earlier attempt can have failed, so
      // ask the world itself whether it has the binding
      const isKnownContext = frameIds.get(executionContextId) === frame.id;
      if (isKnownContext && (await this.flushQueue(devtoolsSession, executionContextId))) return;
      frameIds.set(executionContextId, frame.id);

      await devtoolsSession.send('Runtime.addBinding', {
        name: this.bindingName,
        executionContextId,
      });
      await this.flushQueue(devtoolsSession, executionContextId);
    } catch (error) {
      if (error instanceof CanceledPromiseError) return;
      const message = String((error as Error | undefined)?.message ?? '');
      if (
        message.includes('Cannot find context') ||
        message.includes('Frame with the given id was not found') ||
        message.includes('Target closed') ||
        message.includes('Session closed')
      ) {
        return;
      }
      this.logger.warn('IsolatedCallbacks.installError', { error, frameId: frame.id });
    }
  }

  /**
   * Delivers the calls a world has queued. Resolves false if the world has no binding to deliver them with.
   */
  private async flushQueue(devtoolsSession: DevtoolsSession, contextId: number): Promise<boolean> {
    const { result } = await devtoolsSession.send('Runtime.evaluate', {
      expression: `(() => {
        if (typeof window[${JSON.stringify(this.bindingName)}] !== 'function') return false;
        window[${JSON.stringify(this.queueName)}]?.flush();
        return true;
      })()`,
      contextId,
    });
    return result?.value === true;
  }
}

/**
 * Stringified and wrapped around each isolated-world script that has callbacks. It gives the script a `callback`
 * function. Built-ins are looked up in the isolated world, which page code can't reach.
 */
function isolatedCallbackWrapper(): void {
  const bindingName = BINDING_NAME;
  const queueName = QUEUE_NAME;
  interface IQueue {
    send(message: string): void;
    flush(): void;
  }
  const win = window as unknown as Record<string, unknown>;
  if (!win[queueName]) {
    const pending: string[] = [];
    const newQueue: IQueue = {
      send(message: string): void {
        const binding = win[bindingName];
        if (typeof binding !== 'function' || pending.length) {
          pending.push(message);
          if (typeof binding === 'function') this.flush();
          return;
        }
        binding(message);
      },
      flush(): void {
        const binding = win[bindingName];
        if (typeof binding !== 'function') return;
        while (pending.length) binding(pending.shift());
      },
    };
    win[queueName] = newQueue;
  }
  // biome-ignore lint/correctness/noUnusedVariables: the script put in below calls it
  const callback = (name: string, payload: unknown): void => {
    (win[queueName] as IQueue).send(JSON.stringify({ name, payload }));
  };

  SCRIPT_PLACEHOLDER;
}

declare const BINDING_NAME: string;
declare const QUEUE_NAME: string;
