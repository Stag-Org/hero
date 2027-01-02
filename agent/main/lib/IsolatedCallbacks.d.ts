import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import TypedEventEmitter from '@stag-org/commons/lib/TypedEventEmitter';
import { IConsoleEvents } from '@stag-org/unblocked-specification/agent/browser/IConsole';
import DevtoolsSession from './DevtoolsSession';
import type Frame from './Frame';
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
    private readonly logger;
    readonly bindingName: string;
    readonly queueName: string;
    private readonly frameIdByContext;
    private readonly installsByFrame;
    constructor(logger: IBoundLog);
    forgetSession(devtoolsSession: DevtoolsSession): void;
    injectCallbackIntoScript(script: string): string;
    /**
     * Adds the binding to the frame's current isolated world (once per world) and delivers any queued calls.
     */
    install(frame: Frame): Promise<void>;
    onBindingCalled(devtoolsSession: DevtoolsSession, event: {
        name: string;
        payload: string;
        executionContextId: number;
    }): void;
    private runInstall;
    /**
     * Delivers the calls a world has queued. Resolves false if the world has no binding to deliver them with.
     */
    private flushQueue;
}
