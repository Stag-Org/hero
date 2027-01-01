import { WsTransportToCore } from '@stag-org/net';
import { IJsWorldOptions } from '@stag-org/hero-interfaces/IJsWorld';
import { BlockedResourceType } from '@stag-org/hero-interfaces/ITabOptions';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import TimeoutError from '@stag-org/commons/interfaces/TimeoutError';
import { bindFunctions } from '@stag-org/commons/lib/utils';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import SuperDocument from '@stag-org/awaited-dom/impl/super-klasses/SuperDocument';
import IDomStorage from '@stag-org/unblocked-specification/agent/browser/IDomStorage';
import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import { IRequestInit } from '@stag-org/awaited-dom/base/interfaces/official';
import addGlobalInstance from '@stag-org/commons/lib/addGlobalInstance';
import Response from '@stag-org/awaited-dom/impl/official-klasses/Response';
import {
  ISuperElement,
  ISuperNode,
  ISuperNodeList,
} from '@stag-org/awaited-dom/base/interfaces/super';
import IWaitForResourceOptions from '@stag-org/hero-interfaces/IWaitForResourceOptions';
import IWaitForElementOptions from '@stag-org/hero-interfaces/IWaitForElementOptions';
import {
  ILoadStatus,
  ILocationTrigger,
} from '@stag-org/unblocked-specification/agent/browser/Location';
import Request from '@stag-org/awaited-dom/impl/official-klasses/Request';
import IWaitForOptions from '@stag-org/hero-interfaces/IWaitForOptions';
import {
  IElementIsolate,
  IHTMLFrameElementIsolate,
  IHTMLIFrameElementIsolate,
  IHTMLObjectElementIsolate,
  INodeIsolate,
} from '@stag-org/awaited-dom/base/interfaces/isolate';
import CSSStyleDeclaration from '@stag-org/awaited-dom/impl/official-klasses/CSSStyleDeclaration';
import IHeroMeta from '@stag-org/hero-interfaces/IHeroMeta';
import IScreenshotOptions from '@stag-org/unblocked-specification/agent/browser/IScreenshotOptions';
import { INodeVisibility } from '@stag-org/js-path';
import IClientPlugin, { IClientPluginClass } from '@stag-org/hero-interfaces/IClientPlugin';
import { PluginTypes } from '@stag-org/hero-interfaces/IPluginTypes';
import requirePlugins from '@stag-org/hero-plugin-utils/lib/utils/requirePlugins';
import filterPlugins from '@stag-org/hero-plugin-utils/lib/utils/filterPlugins';
import extractPlugins from '@stag-org/hero-plugin-utils/lib/utils/extractPlugins';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import DisconnectedError from '@stag-org/net/errors/DisconnectedError';
import { IPluginClass } from '@stag-org/hero-interfaces/IPlugin';
import {
  IElementInteractVerification,
  IMousePositionXY,
  isMousePositionXY,
} from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import IDomState, { IDomStateAllFn } from '@stag-org/hero-interfaces/IDomState';
import IResourceFilterProperties from '@stag-org/hero-interfaces/IResourceFilterProperties';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import { EventEmitter } from 'events';
import { inspect } from 'util';
import {
  isUpstreamProxyConnectError,
  isUpstreamProxyExitError,
} from '@stag-org/unblocked-specification/agent/net/UpstreamProxyErrors';
import DetachedElement from './DetachedElement';
import DetachedResource from './DetachedResource';
import WebsocketResource from './WebsocketResource';
import IWaitForResourceFilter from '../interfaces/IWaitForResourceFilter';
import Resource from './Resource';
import Interactor from './Interactor';
import IInteractions, {
  Command,
  IInteraction,
  ITypeInteraction,
} from '../interfaces/IInteractions';
import Tab, { createTab, getCoreTab, getElementCoreFrame } from './Tab';
import IHeroCreateOptions, { IHeroProxyPoolOptions } from '../interfaces/IHeroCreateOptions';
import { IProxyLease, IProxyOutcome, IProxyProvider } from '../interfaces/IProxyProvider';
import AwaitedEventTarget from './AwaitedEventTarget';
import IHeroDefaults from '../interfaces/IHeroDefaults';
import ConnectionFactory from '../connections/ConnectionFactory';
import FrameEnvironment, { getCoreFrameEnvironmentForPosition } from './FrameEnvironment';
import FileChooser from './FileChooser';
import CoreFrameEnvironment from './CoreFrameEnvironment';
import DomState from './DomState';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import { IHttpRequestInit } from '@stag-org/hero-interfaces/IHttpRequest';
import IGotoOptions from '@stag-org/hero-interfaces/IGotoOptions';
import { IChallengeResult } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import HttpResponse from './HttpResponse';
import CoreSession from './CoreSession';
import { InternalPropertiesSymbol } from './internal';
import IWaitForResourcesFilter from '../interfaces/IWaitForResourcesFilter';
import DetachedElements from './DetachedElements';
import DetachedResources from './DetachedResources';
import { IDomExtensionClass, isDomExtensionClass } from './DomExtender';
import ScriptInvocationMeta from './ScriptInvocationMeta';
import CallsiteLocator from './CallsiteLocator';

const { version } = require('../package.json');

export type ISessionOptions = ISessionCreateOptions &
  Pick<IHeroCreateOptions, 'connectionToCore'> &
  // set by the Hero constructor
  Required<
    Pick<ISessionCreateOptions, 'scriptInvocationMeta' | 'dependencyMap' | 'corePluginPaths'>
  >;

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
  public static defaults: IHeroDefaults = {
    blockedResourceTypes: [BlockedResourceType.None],
    shutdownOnProcessSignals: true,
  };

  readonly #options: ISessionOptions;
  readonly #clientPlugins: IClientPlugin[] = [];
  readonly #connectionToCore: ConnectionToHeroCore;
  readonly #didAutoCreateConnection: boolean = false;
  // created on the first command; null when core disconnected while creating it
  #coreSessionPromise?: Promise<CoreSession | Error | null>;
  // both set together with #coreSessionPromise, in #getCoreSessionOrReject
  #tabs!: Tab[];
  #activeTab!: Tab;
  #connected = false;
  #isClosingPromise?: Promise<void>;
  readonly #lifetime = new AbortController();
  #timeout?: NodeJS.Timeout;

  #upstreamProxyRequest?: IHeroProxyPoolOptions;
  #upstreamProxyLease?: HeroProxyLease;

  #detachedElements?: DetachedElements;
  #detachedResources?: DetachedResources;
  #directEventEmitter = new EventEmitter();
  #callsiteLocator: CallsiteLocator;

  get [InternalPropertiesSymbol](): ISharedInternalProperties {
    const coreSessionPromise = (): Promise<CoreSession> => this.#getCoreSessionOrReject();
    const isConnected = (): boolean => this.#connected && !this.#isClosingPromise;
    return {
      clientPlugins: this.#clientPlugins,
      get coreSessionPromise() {
        return coreSessionPromise();
      },
      get isConnected(): boolean {
        return isConnected();
      },
    };
  }

  constructor(createOptions: IHeroCreateOptions = {}) {
    super(() => {
      return {
        target: this.#getCoreSessionOrReject(),
      };
    });

    bindFunctions(this);

    const { name, connectionToCore, callsiteLocator, upstreamProxyUrl, ...options } = createOptions;
    if (typeof upstreamProxyUrl === 'string') {
      (options as ISessionCreateOptions).upstreamProxyUrl = upstreamProxyUrl;
    } else if (upstreamProxyUrl) {
      this.#upstreamProxyRequest = toProxyPoolOptions(upstreamProxyUrl);
    }
    if (!options.resumeSessionId) {
      options.blockedResourceTypes ??= Hero.defaults.blockedResourceTypes;
      options.blockedResourceUrls ??= Hero.defaults.blockedResourceUrls;
      options.interceptedResources ??= Hero.defaults.interceptedResources;
    }
    options.userProfile ??= Hero.defaults.userProfile;

    this.#options = {
      ...options,
      mode: options.mode,
      sessionName: name,
      scriptInvocationMeta: ScriptInvocationMeta.getScriptInvocationMeta(
        options.scriptInvocationMeta,
      ),
      dependencyMap: {},
      corePluginPaths: [],
    } as ISessionOptions;

    this.#callsiteLocator =
      callsiteLocator ?? new CallsiteLocator(this.#options.scriptInvocationMeta.entrypoint);

    if (Hero.defaults.shutdownOnProcessSignals === false) {
      ShutdownHandler.disableSignals = true;
    }

    let connect = connectionToCore;
    if (typeof connect === 'string') connect = { host: connect };

    this.#connectionToCore = ConnectionFactory.createConnection(
      connect ?? {},
      this.#callsiteLocator,
    );

    this.#didAutoCreateConnection = this.#connectionToCore !== connect;
    const budget = this.#connectionToCore.options.instanceTimeoutMillis;
    if (budget != null) {
      this.#timeout = setTimeout(() => {
        this.#lifetime.abort(new TimeoutError('Hero exceeded instanceTimeoutMillis'));
      }, budget).unref();
    }
  }

  public get activeTab(): Tab {
    if (this.#options.mode === 'browserless')
      throw new Error('A browserless session has no active tab.');
    this.#getCoreSessionOrReject().catch(() => null);
    return this.#activeTab;
  }

  public get document(): SuperDocument {
    return this.activeTab.document;
  }

  public get frameEnvironments(): Promise<FrameEnvironment[]> {
    return this.activeTab.frameEnvironments;
  }

  public get isAllContentLoaded(): Promise<boolean> {
    return this.activeTab.isAllContentLoaded;
  }

  public get isDomContentLoaded(): Promise<boolean> {
    return this.activeTab.isDomContentLoaded;
  }

  public get isPaintingStable(): Promise<boolean> {
    return this.activeTab.isPaintingStable;
  }

  public get lastCommandId(): Promise<number> {
    return this.activeTab.lastCommandId;
  }

  public get mainFrameEnvironment(): FrameEnvironment {
    return this.activeTab.mainFrameEnvironment;
  }

  public get sessionId(): Promise<string> {
    const coreSession = this.#getCoreSessionOrReject();
    return coreSession.then(x => x.sessionId);
  }

  /**
   * A secret for this session. A script on another connection needs it to resume this session
   * (resumeSessionToken) or replay its data (replaySessionToken).
   */
  public get sessionToken(): Promise<string> {
    const coreSession = this.#getCoreSessionOrReject();
    return coreSession.then(x => x.sessionToken);
  }

  public get sessionName(): Promise<string | undefined> {
    return Promise.resolve(this.#options.sessionName);
  }

  public get meta(): Promise<IHeroMeta> {
    const coreSession = this.#getCoreSessionOrReject();
    return coreSession.then(x => x.getHeroMeta());
  }

  public get storage(): Promise<IDomStorage> {
    const coreTab = getCoreTab(this.activeTab);
    return coreTab.then(async tab => {
      const profile = await tab.exportUserProfile();
      return profile.storage ?? {};
    });
  }

  public get tabs(): Promise<Tab[]> {
    return this.#refreshedTabs();
  }

  public get url(): Promise<string> {
    return this.activeTab.url;
  }

  /**
   * The proxy leased for this session when it was given a proxy pool, else null. Report how the
   * session went with `report('blocked')` (proxy failures are reported for you).
   */
  public get upstreamProxyLease(): Promise<IProxyLease | null> {
    return this.#getCoreSessionOrReject().then(() => this.#upstreamProxyLease ?? null);
  }

  public get coreHost(): Promise<string | undefined> {
    const transport = this.#connectionToCore.transport;
    if (transport instanceof WsTransportToCore)
      return transport.hostPromise.then(() => transport.host);
    return Promise.resolve(transport.host);
  }

  public get Request(): typeof Request {
    return this.activeTab.Request;
  }

  public get version(): string {
    return version;
  }

  public get detachedElements(): DetachedElements {
    const coreSessionPromise = this.#getCoreSessionOrReject();
    this.#detachedElements ??= new DetachedElements(
      coreSessionPromise,
      Promise.resolve(this.#options.replaySessionId ?? this.sessionId),
    );
    return this.#detachedElements;
  }

  public get detachedResources(): DetachedResources {
    const coreSessionPromise = this.#getCoreSessionOrReject();
    this.#detachedResources ??= new DetachedResources(
      coreSessionPromise,
      Promise.resolve(this.#options.replaySessionId ?? this.sessionId),
    );
    return this.#detachedResources;
  }

  // METHODS

  public async addToDetached(
    name: string,
    elementOrResource: Resource | WebsocketResource | IDomExtensionClass,
  ): Promise<void> {
    if (elementOrResource instanceof Resource || elementOrResource instanceof WebsocketResource) {
      await elementOrResource.$addToDetachedResources(name);
    } else if (isDomExtensionClass(elementOrResource)) {
      await elementOrResource.$addToDetachedElements(name);
    } else {
      throw new Error('The first argument must be an Element or Resource');
    }
  }

  public async detach(elementOrResource: Resource | WebsocketResource): Promise<DetachedResource>;
  public async detach(elementOrResource: IDomExtensionClass): Promise<DetachedElement>;
  public async detach(
    elementOrResource: Resource | WebsocketResource | IDomExtensionClass,
  ): Promise<DetachedResource | DetachedElement> {
    if (elementOrResource instanceof Resource || elementOrResource instanceof WebsocketResource) {
      return await elementOrResource.$detach();
    }
    if (isDomExtensionClass(elementOrResource)) {
      return await elementOrResource.$detach();
    }

    throw new Error('The first argument must be an Element or Resource');
  }

  public close(): Promise<void> {
    if (!this.#connected) {
      clearTimeout(this.#timeout);
      this.#lifetime.abort(new CanceledPromiseError('Hero has been closed'));
    }
    return (this.#isClosingPromise ??= this.#closeSession());
  }

  async #closeSession(): Promise<void> {
    let failure: unknown;
    try {
      const session = await this.#coreSessionPromise;
      if (session instanceof CoreSession) {
        try {
          await session.close();
        } finally {
          this.#upstreamProxyLease?.close();
        }
      }
    } catch (error) {
      if (!(error instanceof DisconnectedError)) failure = error;
    }
    if (this.#didAutoCreateConnection) {
      try {
        await this.#connectionToCore.disconnect();
      } catch (error) {
        if (!(error instanceof DisconnectedError)) failure ??= error;
      }
    }
    if (failure) throw failure;
  }

  public async newTab(): Promise<Tab> {
    const coreTab = this.#getCoreSessionOrReject().then(x => x.newTab());
    await coreTab;
    const tab = createTab(this, coreTab, this.#callsiteLocator);
    this.#tabs.push(tab);
    return tab;
  }

  public async closeTab(tab: Tab): Promise<void> {
    if (!this.#tabs?.includes(tab)) return;
    const coreTab = await getCoreTab(tab);
    await coreTab.close();
    const index = this.#tabs.indexOf(tab);
    if (index >= 0) this.#tabs.splice(index, 1);
    if (this.#activeTab === tab && this.#tabs.length) this.#activeTab = this.#tabs[0];
  }

  public async focusTab(tab: Tab): Promise<void> {
    const coreTab = await getCoreTab(tab);
    await coreTab.focusTab();
    this.#activeTab = tab;
  }

  public async findResource(
    filter: IResourceFilterProperties,
    options?: { sinceCommandId: number },
  ): Promise<Resource | null> {
    return await this.activeTab.findResource(filter, options);
  }

  public async findResources(
    filter: IResourceFilterProperties,
    options?: { sinceCommandId: number },
  ): Promise<Resource[]> {
    return await this.activeTab.findResources(filter, options);
  }

  public async getSnippet<T = any>(key: string): Promise<T | null> {
    const coreSession = await this.#getCoreSessionOrReject();
    const sessionId = this.#options.replaySessionId ?? (await this.sessionId);
    const snippets = await coreSession.getSnippets(sessionId, key);
    if (!snippets.length) return null;

    return snippets[snippets.length - 1].value as T;
  }

  public async setSnippet(key: string, value: any): Promise<void> {
    const coreSession = await this.#getCoreSessionOrReject();
    await coreSession.setSnippet(key, value);
  }

  public async waitForNewTab(options?: IWaitForOptions): Promise<Tab> {
    const coreTab = await getCoreTab(this.activeTab);
    const newCoreTab = coreTab.waitForNewTab(options);
    const popup = await newCoreTab;
    for (let i = 0; i < this.#tabs.length; i++) {
      const existing = this.#tabs[i];
      if ((await existing.tabId) === popup.tabId) return existing;
    }
    const tab = createTab(this, newCoreTab, this.#callsiteLocator);
    this.#tabs.push(tab);
    return tab;
  }

  // INTERACT METHODS

  public async click(
    mousePosition: IMousePositionXY | ISuperElement,
    options?: {
      clickVerification?: IElementInteractVerification;
    },
  ): Promise<void> {
    let coreFrame = await getCoreFrameEnvironmentForPosition(mousePosition);
    coreFrame ??=
      await this.activeTab.mainFrameEnvironment[InternalPropertiesSymbol].coreFramePromise;
    let interaction: IInteraction = { click: mousePosition };
    if (!isMousePositionXY(mousePosition)) {
      interaction = {
        click: {
          element: mousePosition as ISuperElement,
          verification: options?.clickVerification ?? 'elementAtPath',
        },
      };
    }
    await Interactor.run(coreFrame, [interaction]);
  }

  public async getFrameEnvironment(
    frameElement: IHTMLFrameElementIsolate | IHTMLIFrameElementIsolate | IHTMLObjectElementIsolate,
  ): Promise<FrameEnvironment | null> {
    const frame = await getElementCoreFrame(frameElement);
    for (const tab of this.#tabs ?? []) {
      if ((await getCoreTab(tab)) === frame.coreTab) return tab.getFrameEnvironment(frameElement);
    }
    throw new Error('The frame element does not belong to an open tab in this session');
  }

  public async interact(...interactions: IInteractions): Promise<void> {
    if (!interactions.length) return;
    let coreFrame = await getCoreFrameForInteractions(interactions);
    coreFrame ??=
      await this.activeTab.mainFrameEnvironment[InternalPropertiesSymbol].coreFramePromise;
    await Interactor.run(coreFrame, interactions);
  }

  public async scrollTo(mousePosition: IMousePositionXY | ISuperElement): Promise<void> {
    let coreFrame = await getCoreFrameEnvironmentForPosition(mousePosition);
    coreFrame ??=
      await this.activeTab.mainFrameEnvironment[InternalPropertiesSymbol].coreFramePromise;
    await Interactor.run(coreFrame, [{ [Command.scroll]: mousePosition }]);
  }

  public async type(...typeInteractions: ITypeInteraction[]): Promise<void> {
    const coreFrame =
      await this.activeTab.mainFrameEnvironment[InternalPropertiesSymbol].coreFramePromise;
    await Interactor.run(
      coreFrame,
      typeInteractions.map(t => ({ type: t })),
    );
  }

  /**
   * Send an HTTP request from Core with this session's identity, without a tab: the same TLS ClientHello,
   * HTTP/2 settings, headers (in Chrome's order), cookies and upstream proxy as the session's browser. Cookies
   * flow both ways with the browser. Works in a `mode: 'browserless'` session too, where no Chrome is launched.
   * No JavaScript runs, so use it for pages that don't need it, eg, after loading one page in the browser.
   */
  public async request(url: string, init?: IHttpRequestInit): Promise<HttpResponse> {
    const coreSession = await this.#getCoreSessionOrReject();
    const response = await coreSession.request(url, init);
    return new HttpResponse(response);
  }

  /**
   * The DevTools WebSocket URL of this session's browser, for another CDP client such as Patchright
   * (`chromium.connectOverCDP(endpoint)`) or Puppeteer (`puppeteer.connect({ browserWSEndpoint })`).
   * Needs `allowExternalDriver: true`, which Core takes only from a trusted connection in its own process or when it
   * sets `HeroCore.allowClientLaunchOptions`. Chrome listens on 127.0.0.1 only, so the client must run on the
   * machine that runs Core. Use the browser's default context: pages it opens get this session's identity
   * and go through Hero's network layer.
   */
  public async getCdpEndpoint(): Promise<string> {
    const coreSession = await this.#getCoreSessionOrReject();
    return await coreSession.getCdpEndpoint();
  }

  public async exportUserProfile(): Promise<IUserProfile> {
    const coreTab = await getCoreTab(this.activeTab);
    return await coreTab.exportUserProfile();
  }

  // PLUGINS

  public use(PluginObject: string | IClientPluginClass | { [name: string]: IPluginClass }): this {
    const ClientPluginsById: { [id: string]: IClientPluginClass } = {};

    if (this.#coreSessionPromise) {
      throw new Error(
        'You must call .use before any Hero "await" calls (ie, before the Agent connects to Core).',
      );
    }

    if (typeof PluginObject === 'string') {
      const Plugins = requirePlugins(PluginObject as string);
      const CorePlugins = filterPlugins(Plugins, PluginTypes.CorePlugin);
      const ClientPlugins = filterPlugins<IClientPluginClass>(Plugins, PluginTypes.ClientPlugin);
      if (CorePlugins.length) {
        this.#options.corePluginPaths.push(PluginObject);
      }
      ClientPlugins.forEach(ClientPlugin => (ClientPluginsById[ClientPlugin.id] = ClientPlugin));
    } else {
      const ClientPlugins = extractPlugins<IClientPluginClass>(
        PluginObject as any,
        PluginTypes.ClientPlugin,
      );
      ClientPlugins.forEach(ClientPlugin => (ClientPluginsById[ClientPlugin.id] = ClientPlugin));
    }

    const clientPlugins: IClientPlugin[] = [];
    for (const ClientPlugin of Object.values(ClientPluginsById)) {
      const clientPlugin = new ClientPlugin();
      this.#clientPlugins.push(clientPlugin);
      clientPlugins.push(clientPlugin);
      this.#options.dependencyMap[ClientPlugin.id] = ClientPlugin.coreDependencyIds || [];
    }
    // A plugin method may itself be the first command that connects Hero.
    for (const plugin of clientPlugins) {
      plugin.onHero?.(this, this.#sendToActiveTab.bind(this));
    }
    return this;
  }

  /////// METHODS THAT DELEGATE TO ACTIVE TAB //////////////////////////////////////////////////////////////////////////

  public goto(href: string, options?: IGotoOptions): Promise<Resource> {
    return this.activeTab.goto(href, options);
  }

  public waitForChallenge(options?: { timeoutMs?: number }): Promise<IChallengeResult | null> {
    return this.activeTab.waitForChallenge(options);
  }

  public goBack(options?: { timeoutMs?: number }): Promise<string> {
    return this.activeTab.goBack(options);
  }

  public goForward(options?: { timeoutMs?: number }): Promise<string> {
    return this.activeTab.goForward(options);
  }

  public reload(options?: { timeoutMs?: number }): Promise<Resource> {
    return this.activeTab.reload(options);
  }

  public fetch(request: Request | string, init?: IRequestInit): Promise<Response> {
    return this.activeTab.fetch(request, init);
  }

  public getComputedStyle(element: IElementIsolate, pseudoElement?: string): CSSStyleDeclaration {
    return this.activeTab.getComputedStyle(element, pseudoElement);
  }

  public getComputedVisibility(node: INodeIsolate): Promise<INodeVisibility> {
    return this.activeTab.getComputedVisibility(node);
  }

  public getJsValue<T>(path: string, options?: IJsWorldOptions): Promise<T> {
    return this.activeTab.getJsValue<T>(path, options);
  }

  // @deprecated 2021-04-30: Replaced with getComputedVisibility
  public async isElementVisible(element: IElementIsolate): Promise<boolean> {
    return await this.getComputedVisibility(element as any).then(x => x.isVisible);
  }

  public async pause(): Promise<void> {
    const session = await this.#getCoreSessionOrReject();
    await session.pause();
  }

  public querySelector(selector: string): ISuperNode {
    return this.activeTab.querySelector(selector);
  }

  public querySelectorAll(selector: string): ISuperNodeList {
    return this.activeTab.querySelectorAll(selector);
  }

  public xpathSelector(xpath: string, orderedNodeResults = false): ISuperNode {
    return this.activeTab.xpathSelector(xpath, orderedNodeResults);
  }

  public xpathSelectorAll(xpath: string, orderedNodeResults = false): Promise<ISuperNode[]> {
    return this.activeTab.xpathSelectorAll(xpath, orderedNodeResults);
  }

  public takeScreenshot(options?: IScreenshotOptions): Promise<Buffer> {
    return this.activeTab.takeScreenshot(options);
  }

  public waitForPaintingStable(options?: IWaitForOptions): Promise<void> {
    return this.activeTab.waitForPaintingStable(options);
  }

  public waitForResource(
    filter: IWaitForResourceFilter,
    options?: IWaitForResourceOptions,
  ): Promise<Resource | WebsocketResource | null> {
    return this.activeTab.waitForResource(filter, options);
  }

  public waitForResources(
    filter: IWaitForResourcesFilter,
    options?: IWaitForResourceOptions,
  ): Promise<(Resource | WebsocketResource)[]> {
    return this.activeTab.waitForResources(filter, options);
  }

  public waitForElement(
    element: ISuperElement,
    options?: IWaitForElementOptions,
  ): Promise<ISuperElement | null> {
    return this.activeTab.waitForElement(element, options);
  }

  public waitForFileChooser(options?: IWaitForOptions): Promise<FileChooser> {
    return this.activeTab.waitForFileChooser(options);
  }

  public waitForLocation(trigger: ILocationTrigger, options?: IWaitForOptions): Promise<Resource> {
    return this.activeTab.waitForLocation(trigger, options);
  }

  public waitForLoad(status: ILoadStatus, options?: IWaitForOptions): Promise<void> {
    return this.activeTab.waitForLoad(status, options);
  }

  public waitForMillis(millis: number): Promise<void> {
    return this.activeTab.waitForMillis(millis);
  }

  public async waitForState(
    state: IDomState | DomState | IDomStateAllFn,
    options?: Pick<IWaitForOptions, 'timeoutMs'>,
  ): Promise<void> {
    return await this.activeTab.waitForState(state, options);
  }

  public async validateState(state: IDomState | DomState | IDomStateAllFn): Promise<boolean> {
    return await this.activeTab.validateState(state);
  }

  public async flowCommand(
    commandFn: () => Promise<void>,
    optionsOrExitState?: IDomState | IDomStateAllFn | IFlowCommandOptions,
  ): Promise<void> {
    return await this.activeTab.flowCommand(commandFn, optionsOrExitState);
  }

  public async registerFlowHandler(
    name: string,
    state: IDomState | DomState | IDomStateAllFn,
    handlerCallbackFn: (error?: Error) => Promise<any>,
  ): Promise<void> {
    return await this.activeTab.registerFlowHandler(name, state, handlerCallbackFn);
  }

  public async triggerFlowHandlers(): Promise<{
    triggeredFlowHandler?: string;
    matchedFlowHandlers: string[];
  }> {
    return await this.activeTab.triggerFlowHandlers();
  }

  public toJSON(): any {
    // return empty so we can avoid infinite "stringifying" in the test runner
    return {
      type: this.constructor.name,
    };
  }

  /// EVENTS

  public override async addEventListener<K extends keyof IHeroEvents>(
    eventType: K,
    listenerFn: IHeroEvents[K] & Function,
    options?: unknown,
  ): Promise<void> {
    if (eventType === 'connected') {
      this.#directEventEmitter.addListener(eventType, listenerFn);
      return;
    }
    return await super.addEventListener(eventType, listenerFn, options);
  }

  public override on<K extends keyof IHeroEvents>(
    eventType: K,
    listenerFn: IHeroEvents[K] & Function,
    options?: unknown,
  ): Promise<void> {
    if (eventType === 'connected') {
      this.#directEventEmitter.on(eventType, listenerFn);
      return Promise.resolve();
    }
    return super.on(eventType, listenerFn, options);
  }

  public override once<K extends keyof IHeroEvents>(
    eventType: K,
    listenerFn: IHeroEvents[K] & Function,
    options?: unknown,
  ): Promise<void> {
    if (eventType === 'connected') {
      this.#directEventEmitter.once(eventType, listenerFn);
      return Promise.resolve();
    }
    return super.once(eventType, listenerFn, options);
  }

  public override off<K extends keyof IHeroEvents>(
    eventType: K,
    listenerFn: IHeroEvents[K] & Function,
  ): Promise<void> {
    if (eventType === 'connected') {
      this.#directEventEmitter.off(eventType, listenerFn);
      return Promise.resolve();
    }
    return super.off(eventType, listenerFn);
  }

  public override async removeEventListener<K extends keyof IHeroEvents>(
    eventType: K,
    listenerFn: IHeroEvents[K] & Function,
  ): Promise<void> {
    if (eventType === 'connected') {
      this.#directEventEmitter.removeListener(eventType, listenerFn);
      return;
    }
    return await super.removeEventListener(eventType, listenerFn);
  }

  public async connect(): Promise<void> {
    await this.#getCoreSessionOrReject();
  }

  #getCoreSessionOrReject(): Promise<CoreSession> {
    if (!this.#coreSessionPromise) {
      if (this.#isClosingPromise)
        return Promise.reject(new CanceledPromiseError('Hero has been closed'));
      this.#coreSessionPromise = this.#leaseUpstreamProxy()
        .then(() =>
          this.#connectionToCore.createSession(
            this.#options,
            this.#callsiteLocator,
            this.#lifetime.signal,
          ),
        )
        .then(async session => {
          if (!session) throw new CanceledPromiseError('No connection to Hero Core established.');
          try {
            this.#lifetime.signal.throwIfAborted();
            this.#upstreamProxyLease?.onSessionCreated(session);
            this.#connected = true;
            session.once('close', () => {
              clearTimeout(this.#timeout);
              this.#connected = false;
              this.#upstreamProxyLease?.close();
            });
            this.#directEventEmitter.emit('connected');
            return session;
          } catch (error) {
            this.#connected = false;
            await session.close(true).catch(() => null);
            throw error;
          }
        })
        .catch(err => {
          const error = err instanceof Error ? err : new Error(String(err));
          clearTimeout(this.#timeout);
          this.#upstreamProxyLease?.onSessionFailed(error);
          return error;
        });

      if (this.#options.mode === 'browserless') {
        this.#tabs = [];
      } else {
        const coreTab = this.#coreSessionPromise
          .then(x => {
            if (x instanceof Error) throw x;
            if (!x) throw new CanceledPromiseError('No connection to Hero Core established.');
            return x.firstTab;
          })
          .catch(err => err);

        this.#activeTab = createTab(this, coreTab, this.#callsiteLocator);
        this.#tabs = [this.#activeTab];
      }
    }

    return this.#coreSessionPromise.then(coreSession => {
      this.#lifetime.signal.throwIfAborted();
      if (coreSession instanceof CoreSession) return coreSession;
      // core disconnected before the session was created
      if (coreSession === null) {
        throw new CanceledPromiseError('No connection to Hero Core established.');
      }
      throw coreSession;
    });
  }

  async #leaseUpstreamProxy(): Promise<void> {
    const { signal } = this.#lifetime;
    signal.throwIfAborted();
    if (!this.#upstreamProxyRequest) return;
    const { pool, tags, stickyKey } = this.#upstreamProxyRequest;
    // Third-party providers may ignore cancellation. Return any late lease
    // without letting the pending acquire hold up close().
    const pending = new Resolvable<IProxyLease>();
    const cancel = (): void => pending.reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      void pool
        .acquire({ tags, stickyKey, signal })
        .then(acquired => {
          if (pending.isResolved) acquired.release();
          else pending.resolve(acquired);
        })
        .catch(pending.reject);
      const lease = await pending;
      if (signal.aborted) {
        lease.release();
        throw signal.reason;
      }
      this.#upstreamProxyLease = new HeroProxyLease(lease);
      this.#options.upstreamProxyUrl = lease.url;
      if (lease.exitCheck) this.#options.upstreamProxyExitCheck = lease.exitCheck;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }

  async #sendToActiveTab(toPluginId: string, ...args: any[]): Promise<any> {
    const coreSession = await this.#getCoreSessionOrReject();
    const tabId = await this.#activeTab.tabId;
    const coreTab = coreSession.tabsById.get(tabId);
    if (!coreTab) throw new Error(`Tab ${tabId} is not open in this session`);
    return coreTab.commandQueue.run('Tab.runPluginCommand', toPluginId, args);
  }

  async #refreshedTabs(): Promise<Tab[]> {
    const session = await this.#getCoreSessionOrReject();
    const coreTabs = await session.getTabs();
    const wrappers = [...this.#tabs];
    const tabIds = await Promise.all(wrappers.map(x => x.tabId));
    const live = new Set(coreTabs.map(x => x.tabId));
    this.#tabs = this.#tabs.filter(
      tab => !wrappers.includes(tab) || live.has(tabIds[wrappers.indexOf(tab)]),
    );
    for (const coreTab of coreTabs) {
      const hasTab = tabIds.includes(coreTab.tabId);
      if (!hasTab) {
        const tab = createTab(this, Promise.resolve(coreTab), this.#callsiteLocator);
        this.#tabs.push(tab);
      }
    }
    if (!this.#tabs.includes(this.#activeTab) && this.#tabs.length) this.#activeTab = this.#tabs[0];
    return this.#tabs;
  }
}

addGlobalInstance(Hero);

async function getCoreFrameForInteractions(
  interactions: IInteractions,
): Promise<CoreFrameEnvironment | undefined> {
  let selected: CoreFrameEnvironment | undefined;
  for (const interaction of interactions) {
    if (typeof interaction !== 'object') continue;
    for (const element of Object.values(interaction)) {
      const target =
        element && typeof element === 'object' && 'element' in element ? element.element : element;
      const coreFrame = await getCoreFrameEnvironmentForPosition(target);
      if (!coreFrame) continue;
      if (selected && selected !== coreFrame) {
        throw new Error('Interaction targets must belong to the same frame');
      }
      selected = coreFrame;
    }
  }
  return selected;
}

function toProxyPoolOptions(option: IProxyProvider | IHeroProxyPoolOptions): IHeroProxyPoolOptions {
  if (typeof (option as IProxyProvider).acquire === 'function') {
    return { pool: option as IProxyProvider };
  }
  if (typeof (option as IHeroProxyPoolOptions).pool?.acquire === 'function') {
    return option as IHeroProxyPoolOptions;
  }
  throw new TypeError(
    'upstreamProxyUrl must be a url, a proxy pool, or { pool, tags?, stickyKey? }.',
  );
}

/**
 * A session's lease on a pool proxy. Reports proxy failures by itself (at most one per session), and
 * reports "ok" when the session closes if nothing else was reported.
 */
class HeroProxyLease implements IProxyLease {
  #hasReported = false;
  #isClosed = false;

  get url(): string {
    return this.lease.url;
  }

  get name(): string {
    return this.lease.name;
  }

  get tags(): IProxyLease['tags'] {
    return this.lease.tags;
  }

  get exitCheck(): IProxyLease['exitCheck'] {
    return this.lease.exitCheck;
  }

  constructor(private readonly lease: IProxyLease) {}

  report(outcome: IProxyOutcome): void {
    this.#hasReported = true;
    this.lease.report(outcome);
  }

  release(): void {
    this.close();
  }

  onSessionCreated(session: CoreSession): void {
    if (this.lease.exitCheck) this.lease.exitVerified?.();
    session.emitter.on('command-error', (_command: string, error: Error) => {
      if (this.#isClosed || this.#hasReported) return;
      const outcome = getProxyOutcomeForError(error);
      if (outcome) this.report(outcome);
    });
  }

  onSessionFailed(error: Error): void {
    if (this.#isClosed) return;
    const outcome = getProxyOutcomeForError(error);
    this.#isClosed = true;
    try {
      if (outcome) this.report(outcome);
    } finally {
      this.lease.release();
    }
  }

  close(): void {
    if (this.#isClosed) return;
    this.#isClosed = true;
    if (!this.#hasReported) this.report('ok');
    this.lease.release();
  }

  toJSON(): unknown {
    return { name: this.name, tags: this.tags };
  }

  [inspect.custom](): string {
    return `ProxyLease { name: ${JSON.stringify(this.name)} }`;
  }
}

function getProxyOutcomeForError(error: Error): IProxyOutcome | null {
  if (isUpstreamProxyConnectError(error)) return 'proxy-error';
  if (isUpstreamProxyExitError(error)) {
    return error.reason === 'lookup-failed' ? 'proxy-error' : 'exit-mismatch';
  }
  return null;
}
