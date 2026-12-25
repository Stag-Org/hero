import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import IJsPath from '@stag-org/js-path/interfaces/IJsPath';
import { IFrame, IFrameEvents, ILifecycleEvents } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import INavigation from '@stag-org/unblocked-specification/agent/browser/INavigation';
import IPoint from '@stag-org/unblocked-specification/agent/browser/IPoint';
import IWindowOffset from '@stag-org/unblocked-specification/agent/browser/IWindowOffset';
import { ILoadStatus, ILocationTrigger } from '@stag-org/unblocked-specification/agent/browser/Location';
import { NavigationReason } from '@stag-org/unblocked-specification/agent/browser/NavigationReason';
import { IInteractHooks } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import { IElementInteractVerification, IInteractionGroups } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import Protocol from 'devtools-protocol';
import IWaitForOptions from '../interfaces/IWaitForOptions';
import DevtoolsSession from './DevtoolsSession';
import FrameNavigations from './FrameNavigations';
import FrameNavigationsObserver from './FrameNavigationsObserver';
import FramesManager from './FramesManager';
import Interactor from './Interactor';
import { JsPath } from './JsPath';
import { NavigationLoader } from './NavigationLoader';
import Page from './Page';
import PageFrame = Protocol.Page.Frame;
import FrameNavigatedEvent = Protocol.Page.FrameNavigatedEvent;
export default class Frame extends TypedEventEmitter<IFrameEvents> implements IFrame {
    #private;
    readonly frameId: number;
    didSwapOutOfProcess: boolean;
    get id(): string;
    get name(): string;
    get parentId(): string | undefined;
    url?: string;
    get documentUrl(): string | undefined;
    get isDefaultUrl(): boolean;
    get securityOrigin(): string;
    navigationReason?: string;
    disposition?: string;
    get isAttached(): boolean;
    get activeLoader(): NavigationLoader | undefined;
    get childFrames(): Frame[];
    get page(): Page;
    interactor: Interactor;
    jsPath: JsPath;
    activeLoaderId?: string;
    navigationLoadersById: {
        [loaderId: string]: NavigationLoader;
    };
    readonly logger: IBoundLog;
    get hooks(): IInteractHooks;
    navigations: FrameNavigations;
    navigationsObserver: FrameNavigationsObserver;
    devtoolsSession: DevtoolsSession;
    readonly pendingNewDocumentScripts: {
        script: string;
        isolated: boolean;
    }[];
    private outOfProcess?;
    private waitTimeouts;
    private frameElementDevtoolsNodeId?;
    private readonly parentFrame;
    private defaultLoaderId?;
    private startedLoaderId?;
    private internalFrame;
    private closedWithError?;
    private isClosing;
    private defaultContextCreated?;
    private readonly checkIfAttached;
    private inPageCounter;
    private events;
    private devtoolsNodeIdByNodePointerId;
    private _defaultContextId?;
    private get defaultContextId();
    private _isolatedContextId?;
    private get isolatedContextId();
    constructor(framesManager: FramesManager, internalFrame: PageFrame, devtoolsSession: DevtoolsSession, logger: IBoundLog, checkIfAttached: () => boolean, parentFrame: Frame | null);
    updateDevtoolsSession(devtoolsSession: DevtoolsSession): Promise<void>;
    isOopif(): boolean;
    close(error?: Error): void;
    runPendingNewDocumentScripts(): Promise<void>;
    evaluate<T>(expression: string, options?: {
        isolateFromWebPageEnvironment?: boolean;
        shouldAwaitExpression?: boolean;
        retriesWaitingForLoad?: number;
        returnByValue?: boolean;
        includeCommandLineAPI?: boolean;
        timeoutMs?: number;
    }): Promise<T>;
    waitForLoad(options?: IWaitForOptions & {
        loadStatus?: ILoadStatus;
    }): Promise<INavigation | undefined>;
    waitForLocation(trigger: ILocationTrigger, options?: IWaitForOptions): Promise<INavigation | undefined>;
    click(jsPathOrSelector: IJsPath | string, verification?: IElementInteractVerification): Promise<void>;
    interact(...interactionGroups: IInteractionGroups): Promise<void>;
    waitForScrollStop(timeoutMs?: number): Promise<[scrollX: number, scrollY: number]>;
    getWindowOffset(): Promise<IWindowOffset>;
    getNodePointerId(devtoolsObjectId: string): Promise<number | undefined>;
    getFrameElementNodePointerId(): Promise<number | undefined>;
    getContainerOffset(): Promise<IPoint>;
    outerHTML(): Promise<string>;
    waitForLifecycleEvent(event?: keyof ILifecycleEvents, loaderId?: string, timeoutMs?: number): Promise<void>;
    setFileInputFiles(nodePointerId: number, files: string[]): Promise<void>;
    evaluateOnNode<T>(devtoolsObjectId: string, expression: string): Promise<T | undefined>;
    getFrameElementDevtoolsNodeId(): Promise<string | undefined>;
    resolveDevtoolsNodeId(backendNodeId: number, resolveInIsolatedContext?: boolean): Promise<string>;
    trackBackendNodeAsNodePointer(backendNodeId: number): Promise<number | undefined>;
    initiateNavigation(url: string, loaderId: string | undefined): void;
    requestedNavigation(url: string, reason: NavigationReason, disposition: string): void;
    onAttached(internalFrame: PageFrame): void;
    onNavigated(frame: PageFrame, navigatedEvent: FrameNavigatedEvent): void;
    onNavigatedWithinDocument(url: string): void;
    onStoppedLoading(): void;
    waitForDefaultLoader(): Promise<void>;
    waitForNavigationLoader(loaderId?: string, timeoutMs?: number): Promise<void>;
    onLifecycleEvent(name: string, timestamp?: number, pageLoaderId?: string): void;
    toJSON(): Pick<IFrame, 'id' | 'parentId' | 'activeLoader' | 'name' | 'url' | 'navigationReason' | 'disposition'>;
    private waitForContextId;
    /**
     * Finds the id of this frame's main-world execution context without switching the Runtime domain on (#38).
     * Runtime.enable replays the page's buffered console messages, which runs page hooks such as
     * Error.prepareStackTrace, so a page could notice the lookup. Instead, get a handle to an object in the main world
     * and read the context id from the handle's id.
     */
    private lookupDefaultContextId;
    private resetContextIds;
    private setLoader;
    private requireParentFrame;
    private createIsolatedWorld;
    private updateUrl;
    private triggerLifecycleEvent;
}
