import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import { IWorker, IWorkerEvents } from '@stag-org/unblocked-specification/agent/browser/IWorker';
import Protocol from 'devtools-protocol';
import BrowserContext from './BrowserContext';
import DevtoolsSession from './DevtoolsSession';
import NetworkManager from './NetworkManager';
import TargetInfo = Protocol.Target.TargetInfo;
export declare class Worker extends TypedEventEmitter<IWorkerEvents> implements IWorker {
    readonly browserContext: BrowserContext;
    isReady: Promise<Error | null>;
    get isInitializationSent(): Promise<void>;
    hasLoadedResponse: boolean;
    readonly devtoolsSession: DevtoolsSession;
    protected readonly logger: IBoundLog;
    private readonly initializationSent;
    private readonly networkManager;
    private readonly targetInfo;
    private readonly waitingForDebugger;
    private readonly beforeScriptExecution;
    private beforeScriptPause;
    private readonly events;
    private closed;
    get id(): string;
    get url(): string;
    get type(): IWorker['type'];
    constructor(browserContext: BrowserContext, parentNetworkManager: NetworkManager, devtoolsSession: DevtoolsSession, logger: IBoundLog, targetInfo: TargetInfo, waitingForDebugger?: boolean);
    initialize(pageNetworkManager: NetworkManager): Promise<void>;
    evaluate<T>(expression: string, isInitializationScript?: boolean): Promise<T>;
    evaluateBeforeScriptExecution(expression: string): void;
    close(): void;
    private didClose;
    toJSON(): unknown;
    private initializeEmulation;
    private needsLineZeroBreakpoint;
    /**
     * A worker waiting for the debugger has only some of its globals: Chrome installs the rest (BarcodeDetector, GPU,
     * USB, Cache and about 90 others on Chrome 158) when the worker starts, after Runtime.runIfWaitingForDebugger. So
     * emulation that removes or orders those globals pauses the worker once, at the instrumentation breakpoint before
     * its script, when they all exist (#305). The Debugger domain is off again before any of the worker's code runs,
     * so the worker's script can't see it (a `debugger` statement doesn't stop).
     */
    private holdBeforeScriptExecution;
    /**
     * Service workers aren't held before their script: Hero attaches to one through two sessions (the browser's and its
     * page's), and the second session's Runtime.runIfWaitingForDebugger can release the first one's pause. They get the
     * expressions at once, as before #305, so globals Chrome adds when the worker starts are still out of their reach.
     */
    private evaluateBeforeScriptExpressionsNow;
    private resumeAfterEmulation;
}
