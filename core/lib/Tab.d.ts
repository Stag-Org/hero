import { IJsWorldOptions } from '@stag-org/hero-interfaces/IJsWorld';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import ICommandMeta from '@stag-org/hero-interfaces/ICommandMeta';
import IDetachedElement from '@stag-org/hero-interfaces/IDetachedElement';
import IDetachedResource from '@stag-org/hero-interfaces/IDetachedResource';
import IDomStateListenArgs from '@stag-org/hero-interfaces/IDomStateListenArgs';
import IFrameMeta from '@stag-org/hero-interfaces/IFrameMeta';
import IResourceFilterProperties from '@stag-org/hero-interfaces/IResourceFilterProperties';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import { IBlockedResourceType, InterceptedResource } from '@stag-org/hero-interfaces/ITabOptions';
import IWaitForOptions from '@stag-org/hero-interfaces/IWaitForOptions';
import IWaitForResourceOptions from '@stag-org/hero-interfaces/IWaitForResourceOptions';
import MirrorPage from '@stag-org/hero-timetravel/lib/MirrorPage';
import { IJsPath } from '@stag-org/js-path';
import FrameNavigations from '@stag-org/unblocked-agent/lib/FrameNavigations';
import FrameNavigationsObserver from '@stag-org/unblocked-agent/lib/FrameNavigationsObserver';
import Page from '@stag-org/unblocked-agent/lib/Page';
import { IWebsocketMessage } from '@stag-org/unblocked-agent/lib/WebsocketMessages';
import IDialog from '@stag-org/unblocked-specification/agent/browser/IDialog';
import IExecJsPathResult from '@stag-org/unblocked-specification/agent/browser/IExecJsPathResult';
import IFileChooserPrompt from '@stag-org/unblocked-specification/agent/browser/IFileChooserPrompt';
import INavigation from '@stag-org/unblocked-specification/agent/browser/INavigation';
import { IPageEvents } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IScreenshotOptions from '@stag-org/unblocked-specification/agent/browser/IScreenshotOptions';
import { ILoadStatus, ILocationTrigger } from '@stag-org/unblocked-specification/agent/browser/Location';
import { IInteractionGroups } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import { IRemoteEmitFn, IRemoteEventListener } from '../interfaces/IRemoteEventListener';
import { IDomChangeRecord } from '../models/DomChangesTable';
import { IFocusRecord } from '../models/FocusEventsTable';
import { IMouseEventRecord } from '../models/MouseEventsTable';
import { IScrollRecord } from '../models/ScrollEventsTable';
import { IStorageChangesEntry } from '../models/StorageChangesTable';
import { ICommandableTarget } from './CommandRunner';
import DomStateListener from './DomStateListener';
import FrameEnvironment from './FrameEnvironment';
import { IChallengeResult, IDetectedChallenge } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import Session from './Session';
import TabChallenges, { IWaitForChallengeOptions } from './challenges/TabChallenges';
export default class Tab extends TypedEventEmitter<ITabEventParams> implements ISessionMeta, ICommandableTarget, IRemoteEventListener {
    get id(): number;
    readonly parentTabId?: number;
    session: Session;
    private static readonly configuredInterceptors;
    readonly frameEnvironmentsById: Map<number, FrameEnvironment>;
    readonly frameEnvironmentsByDevtoolsId: Map<string, FrameEnvironment>;
    page: Page;
    isClosing: boolean;
    isReady: Promise<void>;
    readonly mirrorPage: MirrorPage;
    readonly challenges: TabChallenges;
    protected readonly logger: IBoundLog;
    private readonly mirrorNetwork;
    private detachedElementsPendingHTML;
    private events;
    private commandRecorder;
    private readonly createdAtCommandId;
    private waitTimeouts;
    private lastFileChooserEvent?;
    private readonly domStateListenersByJsPathId;
    get navigations(): FrameNavigations;
    get navigationsObserver(): FrameNavigationsObserver;
    get url(): string;
    get lastCommandId(): number | undefined;
    get tabId(): number;
    get sessionId(): string;
    get mainFrameId(): number;
    get mainFrameEnvironment(): FrameEnvironment;
    private constructor();
    createMirrorPage(cleanupOnTabClose?: boolean): MirrorPage;
    getFrameEnvironment(frameId?: number): FrameEnvironment | undefined;
    isAllowedCommand(method: string): boolean;
    setBlockedResourceTypes(blockedResourceTypes: IBlockedResourceType[]): Promise<void>;
    setBlockedResourceUrls(blockedUrls: (string | RegExp)[]): void;
    setInterceptedResources(interceptedResources?: InterceptedResource[]): void;
    close(): Promise<void>;
    setOrigin(origin: string): Promise<void>;
    detachResource(name: string, resourceId: number, timestamp: number): Promise<IDetachedResource>;
    getResourceProperty(resourceId: number, propertyPath: 'response.buffer' | 'messages' | 'request.postData'): Promise<Buffer | IWebsocketMessage[] | null | undefined>;
    findResource(filter: IResourceFilterProperties, options?: {
        sinceCommandId: number;
    }): Promise<IResourceMeta | null>;
    findResources(filter: IResourceFilterProperties, options?: {
        sinceCommandId: number;
    }): Promise<IResourceMeta[]>;
    findStorageChange(filter: Omit<IStorageChangesEntry, 'tabId' | 'timestamp' | 'value' | 'meta'>): IStorageChangesEntry;
    interact(...interactionGroups: IInteractionGroups): Promise<void>;
    isPaintingStable(): Promise<boolean>;
    isDomContentLoaded(): Promise<boolean>;
    isAllContentLoaded(): Promise<boolean>;
    getJsValue<T>(path: string, options?: IJsWorldOptions): Promise<T>;
    execJsPath<T>(jsPath: IJsPath): Promise<IExecJsPathResult<T>>;
    getUrl(): Promise<string>;
    waitForLoad(status: ILoadStatus, options?: IWaitForOptions): Promise<INavigation | undefined>;
    waitForLocation(trigger: ILocationTrigger, options?: IWaitForOptions): Promise<IResourceMeta>;
    getFrameEnvironments(): Promise<IFrameMeta[]>;
    goto(url: string, options?: {
        timeoutMs?: number;
        referrer?: string;
        handleChallenges?: boolean | IWaitForChallengeOptions;
    }): Promise<IResourceMeta | undefined>;
    /**
     * Waits for a challenge page (interstitial or widget) in this tab to clear. Resolves with null if there is none.
     */
    waitForChallenge(options?: IWaitForChallengeOptions): Promise<IChallengeResult | null>;
    /** Every challenge this tab ran into, and how each ended. */
    getChallenges(): Promise<IChallengeResult[]>;
    goBack(options?: {
        timeoutMs?: number;
    }): Promise<string | undefined>;
    goForward(options?: {
        timeoutMs?: number;
    }): Promise<string | undefined>;
    reload(options?: {
        timeoutMs?: number;
    }): Promise<IResourceMeta | undefined>;
    focus(): Promise<void>;
    pendingCollects(): Promise<any>;
    onResource(x: ITabEventParams['resource']): void;
    onElementRequested(detachedElement: IDetachedElement, saveToDb?: boolean): Promise<IDetachedElement | null>;
    getElementHtml(detachedElement: IDetachedElement): Promise<IDetachedElement>;
    takeScreenshot(options?: IScreenshotOptions): Promise<Buffer>;
    dismissDialog(accept: boolean, promptText?: string): Promise<void>;
    waitForNewTab(options?: IWaitForOptions): Promise<Tab>;
    waitForResources(filter: IResourceFilterProperties, options?: IWaitForResourceOptions): Promise<IResourceMeta[]>;
    waitForFileChooser(options?: IWaitForOptions): Promise<IFileChooserPrompt>;
    waitForMillis(millis: number): Promise<void>;
    runPluginCommand(toPluginId: string, args: any[]): Promise<any>;
    willRunCommand(command: ICommandMeta): void;
    addDomStateListener(id: string, options: IDomStateListenArgs): DomStateListener;
    flushDomChanges(): Promise<void>;
    getDomChanges(frameId?: number, sinceCommandId?: number): Promise<IDomChangeRecord[]>;
    registerFlowHandler(name: string, id: number, callsitePath: ISourceCodeLocation): Promise<void>;
    registerFlowCommand(id: number, parentId: number, callsitePath: ISourceCodeLocation): Promise<void>;
    assert(batchId: string, domStateIdJsPath: IJsPath): Promise<boolean>;
    addRemoteEventListener(type: 'message' | 'dom-state' | keyof Tab['EventTypes'], emitFn: IRemoteEmitFn, jsPath?: IJsPath, options?: any): Promise<{
        listenerId: string;
    }>;
    removeRemoteEventListener(listenerId: string, options?: any): Promise<any>;
    toJSON(): ISessionMeta;
    private waitForReady;
    private listen;
    private onPageCallback;
    private isResourceFilterMatch;
    private onResourceWillBeRequested;
    private onScreenshot;
    private onStorageUpdated;
    private onFrameCreated;
    private onPageError;
    private onConsole;
    private onTargetCrashed;
    private translateDevtoolsFrameId;
    private onDialogOpening;
    private onFileChooser;
    static create(session: Session, page: Page, parentTabId?: number, openParams?: {
        url: string;
        windowName: string;
    }): Tab;
}
export interface ITabEventParams {
    'child-tab-created': Tab;
    close: null;
    dialog: IDialog;
    console: IPageEvents['console'];
    'page-events': {
        frame: FrameEnvironment;
        records: {
            domChanges: IDomChangeRecord[];
            focusEvents: IFocusRecord[];
            mouseEvents: IMouseEventRecord[];
            scrollEvents: IScrollRecord[];
        };
    };
    'wait-for-domstate': {
        listener: DomStateListener;
    };
    'resource-requested': IResourceMeta;
    resource: IResourceMeta;
    'websocket-message': IWebsocketMessage;
    challenge: IDetectedChallenge & {
        url: string;
        detectedAt: number;
    };
    'challenge-resolved': IChallengeResult;
}
export declare function stringToRegex(str: string): RegExp;
