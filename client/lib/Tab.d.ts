import { IJsWorldOptions } from '@stag-org/hero-interfaces/IJsWorld';
import IGotoOptions from '@stag-org/hero-interfaces/IGotoOptions';
import { IChallengeResult } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import { ISuperElement, ISuperNode, ISuperNodeList } from '@stag-org/awaited-dom/base/interfaces/super';
import { IRequestInit } from '@stag-org/awaited-dom/base/interfaces/official';
import SuperDocument from '@stag-org/awaited-dom/impl/super-klasses/SuperDocument';
import Storage from '@stag-org/awaited-dom/impl/official-klasses/Storage';
import CSSStyleDeclaration from '@stag-org/awaited-dom/impl/official-klasses/CSSStyleDeclaration';
import Request from '@stag-org/awaited-dom/impl/official-klasses/Request';
import { ILoadStatus, ILocationTrigger } from '@stag-org/unblocked-specification/agent/browser/Location';
import IWaitForResourceOptions from '@stag-org/hero-interfaces/IWaitForResourceOptions';
import IWaitForElementOptions from '@stag-org/hero-interfaces/IWaitForElementOptions';
import Response from '@stag-org/awaited-dom/impl/official-klasses/Response';
import IWaitForOptions from '@stag-org/hero-interfaces/IWaitForOptions';
import { IElementIsolate, IHTMLFrameElementIsolate, IHTMLIFrameElementIsolate, IHTMLObjectElementIsolate, INodeIsolate } from '@stag-org/awaited-dom/base/interfaces/isolate';
import IScreenshotOptions from '@stag-org/unblocked-specification/agent/browser/IScreenshotOptions';
import { INodeVisibility } from '@stag-org/js-path';
import IResourceFilterProperties from '@stag-org/hero-interfaces/IResourceFilterProperties';
import IDomState, { IDomStateAllFn } from '@stag-org/hero-interfaces/IDomState';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import CoreTab from './CoreTab';
import Resource from './Resource';
import IWaitForResourceFilter from '../interfaces/IWaitForResourceFilter';
import WebsocketResource from './WebsocketResource';
import AwaitedEventTarget from './AwaitedEventTarget';
import CookieStorage from './CookieStorage';
import Hero from './Hero';
import FrameEnvironment from './FrameEnvironment';
import CoreFrameEnvironment from './CoreFrameEnvironment';
import Dialog from './Dialog';
import IPageConsoleMessage from '@stag-org/hero-interfaces/IPageConsoleMessage';
import FileChooser from './FileChooser';
import DomState from './DomState';
import { InternalPropertiesSymbol } from './internal';
import IWaitForResourcesFilter from '../interfaces/IWaitForResourcesFilter';
import CallsiteLocator from './CallsiteLocator';
interface ISharedInternalProperties {
    coreTabPromise: Promise<CoreTab>;
}
interface IEventType {
    resource: (resource: Resource | WebsocketResource) => void;
    dialog: (dialog: Dialog) => void;
    console: (message: IPageConsoleMessage) => void;
}
export default class Tab extends AwaitedEventTarget<IEventType> {
    #private;
    get [InternalPropertiesSymbol](): ISharedInternalProperties;
    constructor(hero: Hero, coreTabPromise: Promise<CoreTab>, callsiteLocator: CallsiteLocator);
    get tabId(): Promise<number>;
    get lastCommandId(): Promise<number>;
    get url(): Promise<string>;
    get isPaintingStable(): Promise<boolean>;
    get isDomContentLoaded(): Promise<boolean>;
    get isAllContentLoaded(): Promise<boolean>;
    get mainFrameEnvironment(): FrameEnvironment;
    get cookieStorage(): CookieStorage;
    get frameEnvironments(): Promise<FrameEnvironment[]>;
    get document(): SuperDocument;
    get localStorage(): Storage;
    get sessionStorage(): Storage;
    get Request(): typeof Request;
    findResource(filter: IResourceFilterProperties, options?: {
        sinceCommandId: number;
    }): Promise<Resource | null>;
    findResources(filter: IResourceFilterProperties, options?: {
        sinceCommandId: number;
    }): Promise<Resource[]>;
    fetch(request: Request | string, init?: IRequestInit): Promise<Response>;
    getFrameEnvironment(element: IHTMLFrameElementIsolate | IHTMLIFrameElementIsolate | IHTMLObjectElementIsolate): Promise<FrameEnvironment | null>;
    getComputedStyle(element: IElementIsolate, pseudoElement?: string): CSSStyleDeclaration;
    goto(href: string, options?: IGotoOptions): Promise<Resource>;
    /**
     * Waits for a challenge page in this tab (an interstitial such as Cloudflare's "Just a moment...", or a widget
     * such as Turnstile) to clear. Interstitials are waited out; a widget's checkbox is clicked once with
     * human-emulated input. Resolves with null if the tab shows no challenge. Never retries.
     */
    waitForChallenge(options?: {
        timeoutMs?: number;
    }): Promise<IChallengeResult | null>;
    /** Every challenge page this tab ran into, and how each ended. */
    getChallenges(): Promise<IChallengeResult[]>;
    goBack(options?: {
        timeoutMs?: number;
    }): Promise<string>;
    goForward(options?: {
        timeoutMs?: number;
    }): Promise<string>;
    reload(options?: {
        timeoutMs?: number;
    }): Promise<Resource>;
    getJsValue<T>(path: string, options?: IJsWorldOptions): Promise<T>;
    isElementVisible(element: IElementIsolate): Promise<boolean>;
    getComputedVisibility(node: INodeIsolate): Promise<INodeVisibility>;
    querySelector(selector: string): ISuperNode;
    querySelectorAll(selector: string): ISuperNodeList;
    xpathSelector(xpath: string, orderedNodeResults?: boolean): ISuperNode;
    xpathSelectorAll(xpath: string, orderedNodeResults?: boolean): Promise<ISuperNode[]>;
    takeScreenshot(options?: IScreenshotOptions): Promise<Buffer>;
    waitForFileChooser(options?: IWaitForOptions): Promise<FileChooser>;
    waitForPaintingStable(options?: IWaitForOptions): Promise<void>;
    waitForLoad(status: ILoadStatus, options?: IWaitForOptions): Promise<void>;
    waitForState(state: IDomState | DomState | IDomStateAllFn, options?: Pick<IWaitForOptions, 'timeoutMs'>): Promise<void>;
    validateState(state: IDomState | DomState | IDomStateAllFn): Promise<boolean>;
    registerFlowHandler(name: string, state: IDomState | DomState | IDomStateAllFn, handlerFn: (error?: Error) => Promise<any>): Promise<void>;
    triggerFlowHandlers(): Promise<{
        triggeredFlowHandler?: string;
        matchedFlowHandlers: string[];
    }>;
    flowCommand<T = void>(commandFn: () => Promise<T>, optionsOrExitState?: IDomState | IDomStateAllFn | IFlowCommandOptions): Promise<T>;
    waitForResource(filter: IWaitForResourceFilter, options?: IWaitForResourceOptions): Promise<Resource | WebsocketResource | null>;
    waitForResources(filter: IWaitForResourcesFilter, options?: IWaitForResourceOptions): Promise<(Resource | WebsocketResource)[]>;
    waitForElement(element: ISuperElement, options?: IWaitForElementOptions): Promise<ISuperElement | null>;
    waitForLocation(trigger: ILocationTrigger, options?: IWaitForOptions): Promise<Resource>;
    waitForMillis(millis: number): Promise<void>;
    focus(): Promise<void>;
    close(): Promise<void>;
    toJSON(): any;
}
export declare function getElementCoreFrame(element: IHTMLFrameElementIsolate | IHTMLIFrameElementIsolate | IHTMLObjectElementIsolate): Promise<CoreFrameEnvironment>;
export declare function getCoreTab(tab: Tab): Promise<CoreTab>;
export declare function createTab(hero: Hero, coreTab: Promise<CoreTab>, callsiteLocator: CallsiteLocator): Tab;
export {};
