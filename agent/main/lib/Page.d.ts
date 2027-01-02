import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import { IJsPath } from '@stag-org/js-path';
import IDialog from '@stag-org/unblocked-specification/agent/browser/IDialog';
import IExecJsPathResult from '@stag-org/unblocked-specification/agent/browser/IExecJsPathResult';
import INavigation from '@stag-org/unblocked-specification/agent/browser/INavigation';
import { IPage, IPageEvents, TNewDocumentCallbackFn } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IScreenshotOptions from '@stag-org/unblocked-specification/agent/browser/IScreenshotOptions';
import { ILoadStatus, LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import { IElementInteractVerification, IInteractionGroup } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import Protocol from 'devtools-protocol';
import IWaitForOptions from '../interfaces/IWaitForOptions';
import BrowserContext from './BrowserContext';
import DevtoolsSession from './DevtoolsSession';
import DomStorageTracker, { IDomStorageEvents } from './DomStorageTracker';
import Frame from './Frame';
import FramesManager from './FramesManager';
import { Keyboard } from './Keyboard';
import Mouse from './Mouse';
import NetworkManager from './NetworkManager';
import { Worker } from './Worker';
import TargetInfo = Protocol.Target.TargetInfo;
export interface IPageCreateOptions {
    groupName?: string;
    runPageScripts?: boolean;
    enableDomStorageTracker?: boolean;
    triggerPopupOnPageId?: string;
    installJsPathIntoDefaultContext?: boolean;
}
interface IPageLevelEvents extends IPageEvents, IDomStorageEvents {
    'dialog-closed': {
        wasConfirmed: boolean;
        userInput: string;
    };
}
export default class Page extends TypedEventEmitter<IPageLevelEvents> implements IPage {
    keyboard: Keyboard;
    mouse: Mouse;
    workersById: Map<string, Worker>;
    browserContext: BrowserContext;
    readonly opener: Page | null;
    networkManager: NetworkManager;
    framesManager: FramesManager;
    domStorageTracker: DomStorageTracker;
    groupName?: string;
    runPageScripts: boolean;
    popupInitializeFn?: (page: Page, openParams: {
        url: string;
        windowName: string;
    } | undefined) => Promise<any>;
    devtoolsSession: DevtoolsSession;
    targetId: string;
    isClosed: boolean;
    readonly isReady: Promise<void>;
    windowOpenParams?: Protocol.Page.WindowOpenEvent;
    private pendingWindowOpens?;
    installJsPathIntoIsolatedContext: boolean;
    readonly tabId: number;
    activeDialog?: IDialog;
    get id(): string;
    get mainFrame(): Frame;
    get frames(): Frame[];
    get workers(): Worker[];
    get lastActivityId(): number | undefined;
    readonly logger: IBoundLog;
    private isClosing;
    private closeAttempt?;
    private closePromise;
    private readonly events;
    private reportingErrors;
    private readonly attachedWorkers;
    private waitTimeouts;
    private inputReady?;
    constructor(devtoolsSession: DevtoolsSession, targetId: string, browserContext: BrowserContext, logger: IBoundLog, opener: Page | null, pageOptions?: IPageCreateOptions);
    setNetworkRequestInterceptor(networkRequestsFn: (request: Protocol.Fetch.RequestPausedEvent) => Promise<Protocol.Fetch.FulfillRequestRequest | Protocol.Fetch.ContinueRequestRequest>, disableSessionLogging?: boolean): Promise<void>;
    interact(...interactionGroups: IInteractionGroup[]): Promise<void>;
    click(jsPathOrSelector: IJsPath | string, verification?: IElementInteractVerification): Promise<void>;
    type(text: string): Promise<void>;
    addNewDocumentScript(script: string, isolatedEnvironment: boolean, callbacks?: {
        [name: string]: TNewDocumentCallbackFn | null;
    }, devtoolsSession?: DevtoolsSession): Promise<{
        identifier: string;
    }>;
    /**
     * Emit the page's own console messages as 'console' events. Off by default: it switches on Chrome's Console
     * domain, which a real browser never has and which a page may be able to detect (#41). Messages logged in an
     * out-of-process iframe are not relayed.
     */
    relayConsoleMessages(): Promise<void>;
    removeDocumentScript(identifier: string, devtoolsSession?: DevtoolsSession): Promise<void>;
    setJavaScriptEnabled(enabled: boolean): Promise<void>;
    evaluate<T>(expression: string, options?: {
        timeoutMs?: number;
        isolateFromWebPageEnvironment?: boolean;
        /** @deprecated use isolateFromWebPageEnvironment, as Frame.evaluate does */
        isolatedFromWebPageEnvironment?: boolean;
    }): Promise<T>;
    navigate(url: string, options?: {
        referrer?: string;
    }): Promise<{
        loaderId?: string;
    }>;
    goto(url: string, options?: {
        timeoutMs?: number;
        referrer?: string;
    }): Promise<IResourceMeta | undefined>;
    waitForLoad(status: ILoadStatus, options?: IWaitForOptions): Promise<INavigation | undefined>;
    execJsPath<T>(jsPath: IJsPath): Promise<IExecJsPathResult<T>>;
    goBack(options?: {
        timeoutMs?: number;
        waitForLoadStatus?: LoadStatus;
    }): Promise<string | undefined>;
    goForward(options?: {
        timeoutMs?: number;
        waitForLoadStatus?: LoadStatus;
    }): Promise<string | undefined>;
    reload(options?: {
        timeoutMs?: number;
    }): Promise<IResourceMeta | undefined>;
    bringToFront(): Promise<void>;
    /**
     * Headed Chrome drops every input event sent to a newly committed document until that document's
     * first frame reaches the browser (paint holding: input stays away from a page the user can't see
     * yet). Headless Chrome shows frames at once, but a headed window on a busy machine can take
     * seconds, and a click or key sent in that gap is lost without an error. Waits for the document's
     * first paint or, for a page that never reports one (blank), its first animation frame plus Blink's
     * 500 ms commit hold and two more frames; at most 5 seconds. Keyboard and Mouse call this before
     * each event; it evaluates once per document, and never in headless Chrome.
     */
    waitForInputReady(): Promise<void>;
    dismissDialog(accept: boolean, promptText?: string): Promise<void>;
    screenshot(options: IScreenshotOptions): Promise<Buffer>;
    private reportErrors;
    private forwardWorkerErrors;
    onWorkerAttached(devtoolsSession: DevtoolsSession, targetInfo: TargetInfo, waitingForDebugger?: boolean): Promise<Error | null>;
    reset(): Promise<void>;
    close(options?: {
        timeoutMs?: number;
    }): Promise<void>;
    private requestClose;
    onTargetKilled(errorCode: number): void;
    didClose(closeError?: Error): void;
    bindSessionEvents(session: DevtoolsSession): void;
    private cleanup;
    private traverseHistory;
    private whileDocumentSwaps;
    private initialize;
    private onAttachedToTarget;
    private onTargetCrashed;
    private onWindowOpen;
    private onJavascriptDialogOpening;
    private onJavascriptDialogClosed;
    private onMainFrameNavigated;
    private onFileChooserOpened;
    private onScreencastFrame;
    private onWebsocketFrame;
}
export {};
