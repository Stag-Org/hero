import IGotoOptions from '@stag-org/hero-interfaces/IGotoOptions';
import { IChallengeResult } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import IDetachedResource from '@stag-org/hero-interfaces/IDetachedResource';
import ISessionMeta, { ITabSessionMeta } from '@stag-org/hero-interfaces/ISessionMeta';
import { IJsPath } from '@stag-org/js-path';
import IWaitForResourceOptions from '@stag-org/hero-interfaces/IWaitForResourceOptions';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import IConfigureSessionOptions from '@stag-org/hero-interfaces/IConfigureSessionOptions';
import IWaitForOptions from '@stag-org/hero-interfaces/IWaitForOptions';
import IScreenshotOptions from '@stag-org/unblocked-specification/agent/browser/IScreenshotOptions';
import IFrameMeta from '@stag-org/hero-interfaces/IFrameMeta';
import IFileChooserPrompt from '@stag-org/unblocked-specification/agent/browser/IFileChooserPrompt';
import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import IDomState, { IDomStateAllFn } from '@stag-org/hero-interfaces/IDomState';
import IResourceFilterProperties from '@stag-org/hero-interfaces/IResourceFilterProperties';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import CoreCommandQueue from './CoreCommandQueue';
import CoreEventHeap from './CoreEventHeap';
import IWaitForResourceFilter from '../interfaces/IWaitForResourceFilter';
import IJsPathEventTarget from '../interfaces/IJsPathEventTarget';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import CoreFrameEnvironment from './CoreFrameEnvironment';
import CoreSession from './CoreSession';
import IFlowHandler from '../interfaces/IFlowHandler';
import DomState from './DomState';
export default class CoreTab implements IJsPathEventTarget {
    private static waitForStateCommandPlaceholder;
    tabId: number;
    sessionId: string;
    commandQueue: CoreCommandQueue;
    eventHeap: CoreEventHeap;
    readonly coreSession: CoreSession;
    get mainFrameEnvironment(): CoreFrameEnvironment;
    frameEnvironmentsById: Map<number, CoreFrameEnvironment>;
    protected readonly meta: ISessionMeta & {
        sessionName?: string;
        tabId: number;
    };
    private readonly flowCommands;
    private handlingFlow;
    private readonly flowHandlers;
    private readonly connection;
    private readonly mainFrameId;
    constructor(meta: ITabSessionMeta & {
        sessionName?: string;
    }, connection: ConnectionToHeroCore, coreSession: CoreSession);
    waitForState(state: IDomState | DomState | IDomStateAllFn, options?: Pick<IWaitForOptions, 'timeoutMs'>, sourceCode?: {
        callstack: string;
        callsitePath: ISourceCodeLocation[];
    }): Promise<void>;
    validateState(state: IDomState | DomState | IDomStateAllFn, callsitePath: ISourceCodeLocation[]): Promise<boolean>;
    registerFlowHandler(name: string, state: IDomState | DomState | IDomStateAllFn, handlerFn: (error?: Error) => Promise<any>, callsitePath: ISourceCodeLocation[]): Promise<void>;
    runFlowCommand<T>(commandFn: () => Promise<T>, exitState: IDomState | DomState | IDomStateAllFn | undefined, callsitePath: ISourceCodeLocation[], options?: IFlowCommandOptions): Promise<T>;
    shouldRetryFlowHandlers(command: CoreCommandQueue['internalState']['lastCommand'], error: Error): Promise<boolean>;
    triggerFlowHandlers(): Promise<{
        triggeredFlowHandler?: IFlowHandler;
        matchedFlowHandlers: IFlowHandler[];
    }>;
    private checkAndRunFlowHandlers;
    getCoreFrameEnvironments(): Promise<CoreFrameEnvironment[]>;
    getCoreFrameForMeta(frameMeta: IFrameMeta): CoreFrameEnvironment;
    getResourceProperty<T = any>(id: number, propertyPath: string): Promise<T>;
    configure(options: IConfigureSessionOptions): Promise<void>;
    detachResource(name: string | undefined, resourceId: number): Promise<IDetachedResource>;
    goto(href: string, options?: IGotoOptions): Promise<IResourceMeta>;
    waitForChallenge(options?: {
        timeoutMs?: number;
    }): Promise<IChallengeResult | null>;
    getChallenges(): Promise<IChallengeResult[]>;
    goBack(options?: {
        timeoutMs?: number;
    }): Promise<string>;
    goForward(options?: {
        timeoutMs?: number;
    }): Promise<string>;
    findResource(filter: IResourceFilterProperties, options?: {
        sinceCommandId?: number;
    }): Promise<IResourceMeta>;
    findResources(filter: IResourceFilterProperties, options?: {
        sinceCommandId?: number;
    }): Promise<IResourceMeta[]>;
    reload(options?: {
        timeoutMs?: number;
    }): Promise<IResourceMeta>;
    exportUserProfile(): Promise<IUserProfile>;
    takeScreenshot(options?: IScreenshotOptions): Promise<Buffer>;
    waitForFileChooser(options?: IWaitForOptions): Promise<IFileChooserPrompt>;
    waitForResources(filter: Pick<IWaitForResourceFilter, 'url' | 'type'>, opts: IWaitForResourceOptions): Promise<IResourceMeta[]>;
    waitForMillis(millis: number): Promise<void>;
    waitForNewTab(opts?: IWaitForOptions): Promise<CoreTab>;
    focusTab(): Promise<void>;
    dismissDialog(accept: boolean, promptText?: string): Promise<void>;
    onDisconnect(listener: () => void): () => void;
    addEventListener(jsPath: IJsPath | null | undefined, eventType: string, listenerFn: (...args: any[]) => void, options?: any, extras?: Partial<ICoreCommandRequestPayload>): Promise<void>;
    removeEventListener(jsPath: IJsPath | null | undefined, eventType: string, listenerFn: (...args: any[]) => void, options?: any, extras?: Partial<ICoreCommandRequestPayload>): Promise<void>;
    flush(): Promise<void>;
    close(): Promise<void>;
}
