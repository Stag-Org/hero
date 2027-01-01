import { IJsWorldOptions } from '@stag-org/hero-interfaces/IJsWorld';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import SuperDocument from '@stag-org/awaited-dom/impl/super-klasses/SuperDocument';
import IDomStorage from '@stag-org/unblocked-specification/agent/browser/IDomStorage';
import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import { IRequestInit } from '@stag-org/awaited-dom/base/interfaces/official';
import Response from '@stag-org/awaited-dom/impl/official-klasses/Response';
import { ISuperElement, ISuperNode, ISuperNodeList } from '@stag-org/awaited-dom/base/interfaces/super';
import IWaitForResourceOptions from '@stag-org/hero-interfaces/IWaitForResourceOptions';
import IWaitForElementOptions from '@stag-org/hero-interfaces/IWaitForElementOptions';
import { ILoadStatus, ILocationTrigger } from '@stag-org/unblocked-specification/agent/browser/Location';
import Request from '@stag-org/awaited-dom/impl/official-klasses/Request';
import IWaitForOptions from '@stag-org/hero-interfaces/IWaitForOptions';
import { IElementIsolate, IHTMLFrameElementIsolate, IHTMLIFrameElementIsolate, IHTMLObjectElementIsolate, INodeIsolate } from '@stag-org/awaited-dom/base/interfaces/isolate';
import CSSStyleDeclaration from '@stag-org/awaited-dom/impl/official-klasses/CSSStyleDeclaration';
import IHeroMeta from '@stag-org/hero-interfaces/IHeroMeta';
import IScreenshotOptions from '@stag-org/unblocked-specification/agent/browser/IScreenshotOptions';
import { INodeVisibility } from '@stag-org/js-path';
import IClientPlugin, { IClientPluginClass } from '@stag-org/hero-interfaces/IClientPlugin';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import { IPluginClass } from '@stag-org/hero-interfaces/IPlugin';
import { IElementInteractVerification, IMousePositionXY } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import IDomState, { IDomStateAllFn } from '@stag-org/hero-interfaces/IDomState';
import IResourceFilterProperties from '@stag-org/hero-interfaces/IResourceFilterProperties';
import DetachedElement from './DetachedElement';
import DetachedResource from './DetachedResource';
import WebsocketResource from './WebsocketResource';
import IWaitForResourceFilter from '../interfaces/IWaitForResourceFilter';
import Resource from './Resource';
import IInteractions, { ITypeInteraction } from '../interfaces/IInteractions';
import Tab from './Tab';
import IHeroCreateOptions from '../interfaces/IHeroCreateOptions';
import { IProxyLease } from '../interfaces/IProxyProvider';
import AwaitedEventTarget from './AwaitedEventTarget';
import IHeroDefaults from '../interfaces/IHeroDefaults';
import FrameEnvironment from './FrameEnvironment';
import FileChooser from './FileChooser';
import DomState from './DomState';
import { IHttpRequestInit } from '@stag-org/hero-interfaces/IHttpRequest';
import IGotoOptions from '@stag-org/hero-interfaces/IGotoOptions';
import { IChallengeResult } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import HttpResponse from './HttpResponse';
import CoreSession from './CoreSession';
import { InternalPropertiesSymbol } from './internal';
import IWaitForResourcesFilter from '../interfaces/IWaitForResourcesFilter';
import DetachedElements from './DetachedElements';
import DetachedResources from './DetachedResources';
import { IDomExtensionClass } from './DomExtender';
export type ISessionOptions = ISessionCreateOptions & Pick<IHeroCreateOptions, 'connectionToCore'> & Required<Pick<ISessionCreateOptions, 'scriptInvocationMeta' | 'dependencyMap' | 'corePluginPaths'>>;
interface ISharedInternalProperties {
    clientPlugins: IClientPlugin[];
    coreSessionPromise: Promise<CoreSession>;
    isConnected: boolean;
}
interface IHeroEvents {
    close: () => void;
    connected: () => void;
    command: (name: string, commandId: number, args: any[]) => void;
}
export default class Hero extends AwaitedEventTarget<IHeroEvents> {
    #private;
    static defaults: IHeroDefaults;
    get [InternalPropertiesSymbol](): ISharedInternalProperties;
    constructor(createOptions?: IHeroCreateOptions);
    get activeTab(): Tab;
    get document(): SuperDocument;
    get frameEnvironments(): Promise<FrameEnvironment[]>;
    get isAllContentLoaded(): Promise<boolean>;
    get isDomContentLoaded(): Promise<boolean>;
    get isPaintingStable(): Promise<boolean>;
    get lastCommandId(): Promise<number>;
    get mainFrameEnvironment(): FrameEnvironment;
    get sessionId(): Promise<string>;
    /**
     * A secret for this session. A script on another connection needs it to resume this session
     * (resumeSessionToken) or replay its data (replaySessionToken).
     */
    get sessionToken(): Promise<string>;
    get sessionName(): Promise<string | undefined>;
    get meta(): Promise<IHeroMeta>;
    get storage(): Promise<IDomStorage>;
    get tabs(): Promise<Tab[]>;
    get url(): Promise<string>;
    /**
     * The proxy leased for this session when it was given a proxy pool, else null. Report how the
     * session went with `report('blocked')` (proxy failures are reported for you).
     */
    get upstreamProxyLease(): Promise<IProxyLease | null>;
    get coreHost(): Promise<string | undefined>;
    get Request(): typeof Request;
    get version(): string;
    get detachedElements(): DetachedElements;
    get detachedResources(): DetachedResources;
    addToDetached(name: string, elementOrResource: Resource | WebsocketResource | IDomExtensionClass): Promise<void>;
    detach(elementOrResource: Resource | WebsocketResource): Promise<DetachedResource>;
    detach(elementOrResource: Resource | WebsocketResource): Promise<DetachedElement>;
    close(): Promise<void>;
    newTab(): Promise<Tab>;
    closeTab(tab: Tab): Promise<void>;
    focusTab(tab: Tab): Promise<void>;
    findResource(filter: IResourceFilterProperties, options?: {
        sinceCommandId: number;
    }): Promise<Resource | null>;
    findResources(filter: IResourceFilterProperties, options?: {
        sinceCommandId: number;
    }): Promise<Resource[]>;
    getSnippet<T = any>(key: string): Promise<T | null>;
    setSnippet(key: string, value: any): Promise<void>;
    waitForNewTab(options?: IWaitForOptions): Promise<Tab>;
    click(mousePosition: IMousePositionXY | ISuperElement, options?: {
        clickVerification?: IElementInteractVerification;
    }): Promise<void>;
    getFrameEnvironment(frameElement: IHTMLFrameElementIsolate | IHTMLIFrameElementIsolate | IHTMLObjectElementIsolate): Promise<FrameEnvironment | null>;
    interact(...interactions: IInteractions): Promise<void>;
    scrollTo(mousePosition: IMousePositionXY | ISuperElement): Promise<void>;
    type(...typeInteractions: ITypeInteraction[]): Promise<void>;
    /**
     * Send an HTTP request from Core with this session's identity, without a tab: the same TLS ClientHello,
     * HTTP/2 settings, headers (in Chrome's order), cookies and upstream proxy as the session's browser. Cookies
     * flow both ways with the browser. Works in a `mode: 'browserless'` session too, where no Chrome is launched.
     * No JavaScript runs, so use it for pages that don't need it, eg, after loading one page in the browser.
     */
    request(url: string, init?: IHttpRequestInit): Promise<HttpResponse>;
    /**
     * The DevTools WebSocket URL of this session's browser, for another CDP client such as Patchright
     * (`chromium.connectOverCDP(endpoint)`) or Puppeteer (`puppeteer.connect({ browserWSEndpoint })`).
     * Needs `allowExternalDriver: true`, which Core takes only from a trusted connection in its own process or when it
     * sets `HeroCore.allowClientLaunchOptions`. Chrome listens on 127.0.0.1 only, so the client must run on the
     * machine that runs Core. Use the browser's default context: pages it opens get this session's identity
     * and go through Hero's network layer.
     */
    getCdpEndpoint(): Promise<string>;
    exportUserProfile(): Promise<IUserProfile>;
    use(PluginObject: string | IClientPluginClass | {
        [name: string]: IPluginClass;
    }): void;
    goto(href: string, options?: IGotoOptions): Promise<Resource>;
    waitForChallenge(options?: {
        timeoutMs?: number;
    }): Promise<IChallengeResult | null>;
    goBack(options?: {
        timeoutMs?: number;
    }): Promise<string>;
    goForward(options?: {
        timeoutMs?: number;
    }): Promise<string>;
    reload(options?: {
        timeoutMs?: number;
    }): Promise<Resource>;
    fetch(request: Request | string, init?: IRequestInit): Promise<Response>;
    getComputedStyle(element: IElementIsolate, pseudoElement?: string): CSSStyleDeclaration;
    getComputedVisibility(node: INodeIsolate): Promise<INodeVisibility>;
    getJsValue<T>(path: string, options?: IJsWorldOptions): Promise<T>;
    isElementVisible(element: IElementIsolate): Promise<boolean>;
    pause(): Promise<void>;
    querySelector(selector: string): ISuperNode;
    querySelectorAll(selector: string): ISuperNodeList;
    xpathSelector(xpath: string, orderedNodeResults?: boolean): ISuperNode;
    xpathSelectorAll(xpath: string, orderedNodeResults?: boolean): Promise<ISuperNode[]>;
    takeScreenshot(options?: IScreenshotOptions): Promise<Buffer>;
    waitForPaintingStable(options?: IWaitForOptions): Promise<void>;
    waitForResource(filter: IWaitForResourceFilter, options?: IWaitForResourceOptions): Promise<Resource | WebsocketResource | null>;
    waitForResources(filter: IWaitForResourcesFilter, options?: IWaitForResourceOptions): Promise<(Resource | WebsocketResource)[]>;
    waitForElement(element: ISuperElement, options?: IWaitForElementOptions): Promise<ISuperElement | null>;
    waitForFileChooser(options?: IWaitForOptions): Promise<FileChooser>;
    waitForLocation(trigger: ILocationTrigger, options?: IWaitForOptions): Promise<Resource>;
    waitForLoad(status: ILoadStatus, options?: IWaitForOptions): Promise<void>;
    waitForMillis(millis: number): Promise<void>;
    waitForState(state: IDomState | DomState | IDomStateAllFn, options?: Pick<IWaitForOptions, 'timeoutMs'>): Promise<void>;
    validateState(state: IDomState | DomState | IDomStateAllFn): Promise<boolean>;
    flowCommand(commandFn: () => Promise<void>, optionsOrExitState?: IDomState | IDomStateAllFn | IFlowCommandOptions): Promise<void>;
    registerFlowHandler(name: string, state: IDomState | DomState | IDomStateAllFn, handlerCallbackFn: (error?: Error) => Promise<any>): Promise<void>;
    triggerFlowHandlers(): Promise<{
        triggeredFlowHandler?: string;
        matchedFlowHandlers: string[];
    }>;
    toJSON(): any;
    addEventListener<K extends keyof IHeroEvents>(eventType: K, listenerFn: IHeroEvents[K] & Function, options?: unknown): Promise<void>;
    on<K extends keyof IHeroEvents>(eventType: K, listenerFn: IHeroEvents[K] & Function, options?: unknown): Promise<void>;
    once<K extends keyof IHeroEvents>(eventType: K, listenerFn: IHeroEvents[K] & Function, options?: unknown): Promise<void>;
    off<K extends keyof IHeroEvents>(eventType: K, listenerFn: IHeroEvents[K] & Function): Promise<void>;
    removeEventListener<K extends keyof IHeroEvents>(eventType: K, listenerFn: IHeroEvents[K] & Function): Promise<void>;
    connect(): Promise<void>;
}
export {};
