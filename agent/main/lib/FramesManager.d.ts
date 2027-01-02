import Protocol from 'devtools-protocol';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import { IFrameManagerEvents } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import { TNewDocumentCallbackFn } from '@stag-org/unblocked-specification/agent/browser/IPage';
import DevtoolsSession from './DevtoolsSession';
import Frame from './Frame';
import ShadowRootTracker from './ShadowRootTracker';
import Page from './Page';
import TargetInfo = Protocol.Target.TargetInfo;
export declare const DEFAULT_PAGE = "about:blank";
export declare const ISOLATED_WORLD = "__agent_world__";
export default class FramesManager extends TypedEventEmitter<IFrameManagerEvents> {
    readonly framesById: Map<string, Frame>;
    readonly framesByFrameId: Map<number, Frame>;
    readonly page: Page;
    readonly pendingNewDocumentScripts: {
        script: string;
        isolated: boolean;
        identifier: string;
        session: DevtoolsSession;
    }[];
    mainFrameId: string;
    get main(): Frame;
    get activeFrames(): Frame[];
    devtoolsSession: DevtoolsSession;
    readonly shadowRoots: ShadowRootTracker;
    protected readonly logger: IBoundLog;
    private onFrameCreatedResourceEventsByFrameId;
    private get resources();
    private attachedFrameIds;
    private readonly events;
    private readonly networkManager;
    private readonly domStorageTracker;
    private pageCallbacks;
    private console;
    private readonly isolatedCallbacks;
    private isReady?;
    private readonly frameReadiness;
    private isClosed;
    constructor(page: Page, devtoolsSession: DevtoolsSession);
    initialize(devtoolsSession: DevtoolsSession): Promise<void>;
    reset(): void;
    close(error?: Error): void;
    addNewDocumentScript(script: string, installInIsolatedScope?: boolean, callbacks?: {
        [name: string]: TNewDocumentCallbackFn | null;
    }, devtoolsSession?: DevtoolsSession): Promise<{
        identifier: string;
    }>;
    checkForResolvedNavigation(browserRequestId: string, resource: IResourceMeta, error?: Error): boolean;
    frameWithPendingNavigation(browserRequestId: string | undefined, requestedUrl: string | undefined, finalUrl: string | undefined): Frame | null;
    clearChildFrames(): void;
    onFrameTargetAttached(devtoolsSession: DevtoolsSession, target: TargetInfo): Promise<void>;
    getSecurityOrigins(): {
        origin: string;
        frameId: string;
    }[];
    waitForFrame(frameDetails: {
        frameId: string;
        loaderId?: string;
    }, url: string, isInitiatingNavigation?: boolean): Promise<void>;
    private onFrameNavigated;
    private onFrameStoppedLoading;
    private onFrameRequestedNavigation;
    private onFrameNavigatedWithinDocument;
    private detachDescendants;
    private onFrameDetached;
    private onFrameAttached;
    private onLifecycleEvent;
    private onDomPaintEvent;
    private recurseFrameTree;
    private recordFrame;
    private replayMissedResourceEventsAfterFrameAttached;
    private getFrameForEventOrQueueForReady;
    private onResourceWillBeRequested;
    private onResourceWasRequested;
    private onResourceLoaded;
    private onResourceFailed;
    private onNavigationResourceResponse;
    /**
     * Emit the page's own console messages as the page's 'console' event. Off unless called: it switches on the
     * Console domain, which a real browser never has and which a page may be able to detect (#41).
     */
    relayConsoleMessages(): Promise<void>;
    private onPageConsoleMessage;
    private onCallbackReceived;
}
