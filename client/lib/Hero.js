"use strict";
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _Hero_instances, _Hero_options, _Hero_clientPlugins, _Hero_connectionToCore, _Hero_didAutoCreateConnection, _Hero_coreSessionPromise, _Hero_tabs, _Hero_activeTab, _Hero_connected, _Hero_isClosingPromise, _Hero_lifetime, _Hero_timeout, _Hero_upstreamProxyRequest, _Hero_upstreamProxyLease, _Hero_detachedElements, _Hero_detachedResources, _Hero_directEventEmitter, _Hero_callsiteLocator, _Hero_closeSession, _Hero_getCoreSessionOrReject, _Hero_leaseUpstreamProxy, _Hero_sendToActiveTab, _Hero_refreshedTabs, _HeroProxyLease_hasReported, _HeroProxyLease_isClosed;
Object.defineProperty(exports, "__esModule", { value: true });
const net_1 = require("@stag-org/net");
const ITabOptions_1 = require("@stag-org/hero-interfaces/ITabOptions");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const TimeoutError_1 = __importDefault(require("@stag-org/commons/interfaces/TimeoutError"));
const utils_1 = require("@stag-org/commons/lib/utils");
const addGlobalInstance_1 = __importDefault(require("@stag-org/commons/lib/addGlobalInstance"));
const IPluginTypes_1 = require("@stag-org/hero-interfaces/IPluginTypes");
const requirePlugins_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/utils/requirePlugins"));
const filterPlugins_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/utils/filterPlugins"));
const extractPlugins_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/utils/extractPlugins"));
const DisconnectedError_1 = __importDefault(require("@stag-org/net/errors/DisconnectedError"));
const IInteractions_1 = require("@stag-org/unblocked-specification/agent/interact/IInteractions");
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const events_1 = require("events");
const util_1 = require("util");
const UpstreamProxyErrors_1 = require("@stag-org/unblocked-specification/agent/net/UpstreamProxyErrors");
const WebsocketResource_1 = __importDefault(require("./WebsocketResource"));
const Resource_1 = __importDefault(require("./Resource"));
const Interactor_1 = __importDefault(require("./Interactor"));
const IInteractions_2 = require("../interfaces/IInteractions");
const Tab_1 = require("./Tab");
const AwaitedEventTarget_1 = __importDefault(require("./AwaitedEventTarget"));
const ConnectionFactory_1 = __importDefault(require("../connections/ConnectionFactory"));
const FrameEnvironment_1 = require("./FrameEnvironment");
const HttpResponse_1 = __importDefault(require("./HttpResponse"));
const CoreSession_1 = __importDefault(require("./CoreSession"));
const internal_1 = require("./internal");
const DetachedElements_1 = __importDefault(require("./DetachedElements"));
const DetachedResources_1 = __importDefault(require("./DetachedResources"));
const DomExtender_1 = require("./DomExtender");
const ScriptInvocationMeta_1 = __importDefault(require("./ScriptInvocationMeta"));
const CallsiteLocator_1 = __importDefault(require("./CallsiteLocator"));
const { version } = require('../package.json');
class Hero extends AwaitedEventTarget_1.default {
    get [(_Hero_options = new WeakMap(), _Hero_clientPlugins = new WeakMap(), _Hero_connectionToCore = new WeakMap(), _Hero_didAutoCreateConnection = new WeakMap(), _Hero_coreSessionPromise = new WeakMap(), _Hero_tabs = new WeakMap(), _Hero_activeTab = new WeakMap(), _Hero_connected = new WeakMap(), _Hero_isClosingPromise = new WeakMap(), _Hero_lifetime = new WeakMap(), _Hero_timeout = new WeakMap(), _Hero_upstreamProxyRequest = new WeakMap(), _Hero_upstreamProxyLease = new WeakMap(), _Hero_detachedElements = new WeakMap(), _Hero_detachedResources = new WeakMap(), _Hero_directEventEmitter = new WeakMap(), _Hero_callsiteLocator = new WeakMap(), _Hero_instances = new WeakSet(), internal_1.InternalPropertiesSymbol)]() {
        const coreSessionPromise = () => __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        const isConnected = () => __classPrivateFieldGet(this, _Hero_connected, "f") && !__classPrivateFieldGet(this, _Hero_isClosingPromise, "f");
        return {
            clientPlugins: __classPrivateFieldGet(this, _Hero_clientPlugins, "f"),
            get coreSessionPromise() {
                return coreSessionPromise();
            },
            get isConnected() {
                return isConnected();
            },
        };
    }
    constructor(createOptions = {}) {
        super(() => {
            return {
                target: __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this),
            };
        });
        _Hero_instances.add(this);
        _Hero_options.set(this, void 0);
        _Hero_clientPlugins.set(this, []);
        _Hero_connectionToCore.set(this, void 0);
        _Hero_didAutoCreateConnection.set(this, false);
        // created on the first command; null when core disconnected while creating it
        _Hero_coreSessionPromise.set(this, void 0);
        // both set together with #coreSessionPromise, in #getCoreSessionOrReject
        _Hero_tabs.set(this, void 0);
        _Hero_activeTab.set(this, void 0);
        _Hero_connected.set(this, false);
        _Hero_isClosingPromise.set(this, void 0);
        _Hero_lifetime.set(this, new AbortController());
        _Hero_timeout.set(this, void 0);
        _Hero_upstreamProxyRequest.set(this, void 0);
        _Hero_upstreamProxyLease.set(this, void 0);
        _Hero_detachedElements.set(this, void 0);
        _Hero_detachedResources.set(this, void 0);
        _Hero_directEventEmitter.set(this, new events_1.EventEmitter());
        _Hero_callsiteLocator.set(this, void 0);
        (0, utils_1.bindFunctions)(this);
        const { name, connectionToCore, callsiteLocator, upstreamProxyUrl, ...options } = createOptions;
        if (typeof upstreamProxyUrl === 'string') {
            options.upstreamProxyUrl = upstreamProxyUrl;
        }
        else if (upstreamProxyUrl) {
            __classPrivateFieldSet(this, _Hero_upstreamProxyRequest, toProxyPoolOptions(upstreamProxyUrl), "f");
        }
        if (!options.resumeSessionId) {
            options.blockedResourceTypes ??= Hero.defaults.blockedResourceTypes;
            options.blockedResourceUrls ??= Hero.defaults.blockedResourceUrls;
            options.interceptedResources ??= Hero.defaults.interceptedResources;
        }
        options.userProfile ??= Hero.defaults.userProfile;
        __classPrivateFieldSet(this, _Hero_options, {
            ...options,
            mode: options.mode,
            sessionName: name,
            scriptInvocationMeta: ScriptInvocationMeta_1.default.getScriptInvocationMeta(options.scriptInvocationMeta),
            dependencyMap: {},
            corePluginPaths: [],
        }, "f");
        __classPrivateFieldSet(this, _Hero_callsiteLocator, callsiteLocator ?? new CallsiteLocator_1.default(__classPrivateFieldGet(this, _Hero_options, "f").scriptInvocationMeta.entrypoint), "f");
        if (Hero.defaults.shutdownOnProcessSignals === false) {
            ShutdownHandler_1.default.disableSignals = true;
        }
        let connect = connectionToCore;
        if (typeof connect === 'string')
            connect = { host: connect };
        __classPrivateFieldSet(this, _Hero_connectionToCore, ConnectionFactory_1.default.createConnection(connect ?? {}, __classPrivateFieldGet(this, _Hero_callsiteLocator, "f")), "f");
        __classPrivateFieldSet(this, _Hero_didAutoCreateConnection, __classPrivateFieldGet(this, _Hero_connectionToCore, "f") !== connect, "f");
        const budget = __classPrivateFieldGet(this, _Hero_connectionToCore, "f").options.instanceTimeoutMillis;
        if (budget != null) {
            __classPrivateFieldSet(this, _Hero_timeout, setTimeout(() => {
                __classPrivateFieldGet(this, _Hero_lifetime, "f").abort(new TimeoutError_1.default('Hero exceeded instanceTimeoutMillis'));
            }, budget).unref(), "f");
        }
    }
    get activeTab() {
        if (__classPrivateFieldGet(this, _Hero_options, "f").mode === 'browserless')
            throw new Error('A browserless session has no active tab.');
        __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this).catch(() => null);
        return __classPrivateFieldGet(this, _Hero_activeTab, "f");
    }
    get document() {
        return this.activeTab.document;
    }
    get frameEnvironments() {
        return this.activeTab.frameEnvironments;
    }
    get isAllContentLoaded() {
        return this.activeTab.isAllContentLoaded;
    }
    get isDomContentLoaded() {
        return this.activeTab.isDomContentLoaded;
    }
    get isPaintingStable() {
        return this.activeTab.isPaintingStable;
    }
    get lastCommandId() {
        return this.activeTab.lastCommandId;
    }
    get mainFrameEnvironment() {
        return this.activeTab.mainFrameEnvironment;
    }
    get sessionId() {
        const coreSession = __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        return coreSession.then(x => x.sessionId);
    }
    /**
     * A secret for this session. A script on another connection needs it to resume this session
     * (resumeSessionToken) or replay its data (replaySessionToken).
     */
    get sessionToken() {
        const coreSession = __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        return coreSession.then(x => x.sessionToken);
    }
    get sessionName() {
        return Promise.resolve(__classPrivateFieldGet(this, _Hero_options, "f").sessionName);
    }
    get meta() {
        const coreSession = __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        return coreSession.then(x => x.getHeroMeta());
    }
    get storage() {
        const coreTab = (0, Tab_1.getCoreTab)(this.activeTab);
        return coreTab.then(async (tab) => {
            const profile = await tab.exportUserProfile();
            return profile.storage ?? {};
        });
    }
    get tabs() {
        return __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_refreshedTabs).call(this);
    }
    get url() {
        return this.activeTab.url;
    }
    /**
     * The proxy leased for this session when it was given a proxy pool, else null. Report how the
     * session went with `report('blocked')` (proxy failures are reported for you).
     */
    get upstreamProxyLease() {
        return __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this).then(() => __classPrivateFieldGet(this, _Hero_upstreamProxyLease, "f") ?? null);
    }
    get coreHost() {
        const transport = __classPrivateFieldGet(this, _Hero_connectionToCore, "f").transport;
        if (transport instanceof net_1.WsTransportToCore)
            return transport.hostPromise.then(() => transport.host);
        return Promise.resolve(transport.host);
    }
    get Request() {
        return this.activeTab.Request;
    }
    get version() {
        return version;
    }
    get detachedElements() {
        const coreSessionPromise = __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        __classPrivateFieldGet(this, _Hero_detachedElements, "f") ?? __classPrivateFieldSet(this, _Hero_detachedElements, new DetachedElements_1.default(coreSessionPromise, Promise.resolve(__classPrivateFieldGet(this, _Hero_options, "f").replaySessionId ?? this.sessionId)), "f");
        return __classPrivateFieldGet(this, _Hero_detachedElements, "f");
    }
    get detachedResources() {
        const coreSessionPromise = __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        __classPrivateFieldGet(this, _Hero_detachedResources, "f") ?? __classPrivateFieldSet(this, _Hero_detachedResources, new DetachedResources_1.default(coreSessionPromise, Promise.resolve(__classPrivateFieldGet(this, _Hero_options, "f").replaySessionId ?? this.sessionId)), "f");
        return __classPrivateFieldGet(this, _Hero_detachedResources, "f");
    }
    // METHODS
    async addToDetached(name, elementOrResource) {
        if (elementOrResource instanceof Resource_1.default || elementOrResource instanceof WebsocketResource_1.default) {
            await elementOrResource.$addToDetachedResources(name);
        }
        else if ((0, DomExtender_1.isDomExtensionClass)(elementOrResource)) {
            await elementOrResource.$addToDetachedElements(name);
        }
        else {
            throw new Error('The first argument must be an Element or Resource');
        }
    }
    async detach(elementOrResource) {
        if (elementOrResource instanceof Resource_1.default || elementOrResource instanceof WebsocketResource_1.default) {
            return await elementOrResource.$detach();
        }
        if ((0, DomExtender_1.isDomExtensionClass)(elementOrResource)) {
            return await elementOrResource.$detach();
        }
        throw new Error('The first argument must be an Element or Resource');
    }
    close() {
        if (!__classPrivateFieldGet(this, _Hero_connected, "f")) {
            clearTimeout(__classPrivateFieldGet(this, _Hero_timeout, "f"));
            __classPrivateFieldGet(this, _Hero_lifetime, "f").abort(new IPendingWaitEvent_1.CanceledPromiseError('Hero has been closed'));
        }
        return (__classPrivateFieldGet(this, _Hero_isClosingPromise, "f") ?? __classPrivateFieldSet(this, _Hero_isClosingPromise, __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_closeSession).call(this), "f"));
    }
    async newTab() {
        const coreTab = __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this).then(x => x.newTab());
        await coreTab;
        const tab = (0, Tab_1.createTab)(this, coreTab, __classPrivateFieldGet(this, _Hero_callsiteLocator, "f"));
        __classPrivateFieldGet(this, _Hero_tabs, "f").push(tab);
        return tab;
    }
    async closeTab(tab) {
        if (!__classPrivateFieldGet(this, _Hero_tabs, "f")?.includes(tab))
            return;
        const coreTab = await (0, Tab_1.getCoreTab)(tab);
        await coreTab.close();
        const index = __classPrivateFieldGet(this, _Hero_tabs, "f").indexOf(tab);
        if (index >= 0)
            __classPrivateFieldGet(this, _Hero_tabs, "f").splice(index, 1);
        if (__classPrivateFieldGet(this, _Hero_activeTab, "f") === tab && __classPrivateFieldGet(this, _Hero_tabs, "f").length)
            __classPrivateFieldSet(this, _Hero_activeTab, __classPrivateFieldGet(this, _Hero_tabs, "f")[0], "f");
    }
    async focusTab(tab) {
        const coreTab = await (0, Tab_1.getCoreTab)(tab);
        await coreTab.focusTab();
        __classPrivateFieldSet(this, _Hero_activeTab, tab, "f");
    }
    async findResource(filter, options) {
        return await this.activeTab.findResource(filter, options);
    }
    async findResources(filter, options) {
        return await this.activeTab.findResources(filter, options);
    }
    async getSnippet(key) {
        const coreSession = await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        const sessionId = __classPrivateFieldGet(this, _Hero_options, "f").replaySessionId ?? (await this.sessionId);
        const snippets = await coreSession.getSnippets(sessionId, key);
        if (!snippets.length)
            return null;
        return snippets[snippets.length - 1].value;
    }
    async setSnippet(key, value) {
        const coreSession = await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        await coreSession.setSnippet(key, value);
    }
    async waitForNewTab(options) {
        const coreTab = await (0, Tab_1.getCoreTab)(this.activeTab);
        const newCoreTab = coreTab.waitForNewTab(options);
        const popup = await newCoreTab;
        for (let i = 0; i < __classPrivateFieldGet(this, _Hero_tabs, "f").length; i++) {
            const existing = __classPrivateFieldGet(this, _Hero_tabs, "f")[i];
            if ((await existing.tabId) === popup.tabId)
                return existing;
        }
        const tab = (0, Tab_1.createTab)(this, newCoreTab, __classPrivateFieldGet(this, _Hero_callsiteLocator, "f"));
        __classPrivateFieldGet(this, _Hero_tabs, "f").push(tab);
        return tab;
    }
    // INTERACT METHODS
    async click(mousePosition, options) {
        let coreFrame = await (0, FrameEnvironment_1.getCoreFrameEnvironmentForPosition)(mousePosition);
        coreFrame ??=
            await this.activeTab.mainFrameEnvironment[internal_1.InternalPropertiesSymbol].coreFramePromise;
        let interaction = { click: mousePosition };
        if (!(0, IInteractions_1.isMousePositionXY)(mousePosition)) {
            interaction = {
                click: {
                    element: mousePosition,
                    verification: options?.clickVerification ?? 'elementAtPath',
                },
            };
        }
        await Interactor_1.default.run(coreFrame, [interaction]);
    }
    async getFrameEnvironment(frameElement) {
        const frame = await (0, Tab_1.getElementCoreFrame)(frameElement);
        for (const tab of __classPrivateFieldGet(this, _Hero_tabs, "f") ?? []) {
            if ((await (0, Tab_1.getCoreTab)(tab)) === frame.coreTab)
                return tab.getFrameEnvironment(frameElement);
        }
        throw new Error('The frame element does not belong to an open tab in this session');
    }
    async interact(...interactions) {
        if (!interactions.length)
            return;
        let coreFrame = await getCoreFrameForInteractions(interactions);
        coreFrame ??=
            await this.activeTab.mainFrameEnvironment[internal_1.InternalPropertiesSymbol].coreFramePromise;
        await Interactor_1.default.run(coreFrame, interactions);
    }
    async scrollTo(mousePosition) {
        let coreFrame = await (0, FrameEnvironment_1.getCoreFrameEnvironmentForPosition)(mousePosition);
        coreFrame ??=
            await this.activeTab.mainFrameEnvironment[internal_1.InternalPropertiesSymbol].coreFramePromise;
        await Interactor_1.default.run(coreFrame, [{ [IInteractions_2.Command.scroll]: mousePosition }]);
    }
    async type(...typeInteractions) {
        const coreFrame = await this.activeTab.mainFrameEnvironment[internal_1.InternalPropertiesSymbol].coreFramePromise;
        await Interactor_1.default.run(coreFrame, typeInteractions.map(t => ({ type: t })));
    }
    /**
     * Send an HTTP request from Core with this session's identity, without a tab: the same TLS ClientHello,
     * HTTP/2 settings, headers (in Chrome's order), cookies and upstream proxy as the session's browser. Cookies
     * flow both ways with the browser. Works in a `mode: 'browserless'` session too, where no Chrome is launched.
     * No JavaScript runs, so use it for pages that don't need it, eg, after loading one page in the browser.
     */
    async request(url, init) {
        const coreSession = await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        const response = await coreSession.request(url, init);
        return new HttpResponse_1.default(response);
    }
    /**
     * The DevTools WebSocket URL of this session's browser, for another CDP client such as Patchright
     * (`chromium.connectOverCDP(endpoint)`) or Puppeteer (`puppeteer.connect({ browserWSEndpoint })`).
     * Needs `allowExternalDriver: true`, which Core takes only from a trusted connection in its own process or when it
     * sets `HeroCore.allowClientLaunchOptions`. Chrome listens on 127.0.0.1 only, so the client must run on the
     * machine that runs Core. Use the browser's default context: pages it opens get this session's identity
     * and go through Hero's network layer.
     */
    async getCdpEndpoint() {
        const coreSession = await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        return await coreSession.getCdpEndpoint();
    }
    async exportUserProfile() {
        const coreTab = await (0, Tab_1.getCoreTab)(this.activeTab);
        return await coreTab.exportUserProfile();
    }
    // PLUGINS
    use(PluginObject) {
        const ClientPluginsById = {};
        if (__classPrivateFieldGet(this, _Hero_coreSessionPromise, "f")) {
            throw new Error('You must call .use before any Hero "await" calls (ie, before the Agent connects to Core).');
        }
        if (typeof PluginObject === 'string') {
            const Plugins = (0, requirePlugins_1.default)(PluginObject);
            const CorePlugins = (0, filterPlugins_1.default)(Plugins, IPluginTypes_1.PluginTypes.CorePlugin);
            const ClientPlugins = (0, filterPlugins_1.default)(Plugins, IPluginTypes_1.PluginTypes.ClientPlugin);
            if (CorePlugins.length) {
                __classPrivateFieldGet(this, _Hero_options, "f").corePluginPaths.push(PluginObject);
            }
            ClientPlugins.forEach(ClientPlugin => (ClientPluginsById[ClientPlugin.id] = ClientPlugin));
        }
        else {
            const ClientPlugins = (0, extractPlugins_1.default)(PluginObject, IPluginTypes_1.PluginTypes.ClientPlugin);
            ClientPlugins.forEach(ClientPlugin => (ClientPluginsById[ClientPlugin.id] = ClientPlugin));
        }
        const clientPlugins = [];
        for (const ClientPlugin of Object.values(ClientPluginsById)) {
            const clientPlugin = new ClientPlugin();
            __classPrivateFieldGet(this, _Hero_clientPlugins, "f").push(clientPlugin);
            clientPlugins.push(clientPlugin);
            __classPrivateFieldGet(this, _Hero_options, "f").dependencyMap[ClientPlugin.id] = ClientPlugin.coreDependencyIds || [];
        }
        // A plugin method may itself be the first command that connects Hero.
        for (const plugin of clientPlugins) {
            plugin.onHero?.(this, __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_sendToActiveTab).bind(this));
        }
        return this;
    }
    /////// METHODS THAT DELEGATE TO ACTIVE TAB //////////////////////////////////////////////////////////////////////////
    goto(href, options) {
        return this.activeTab.goto(href, options);
    }
    waitForChallenge(options) {
        return this.activeTab.waitForChallenge(options);
    }
    goBack(options) {
        return this.activeTab.goBack(options);
    }
    goForward(options) {
        return this.activeTab.goForward(options);
    }
    reload(options) {
        return this.activeTab.reload(options);
    }
    fetch(request, init) {
        return this.activeTab.fetch(request, init);
    }
    getComputedStyle(element, pseudoElement) {
        return this.activeTab.getComputedStyle(element, pseudoElement);
    }
    getComputedVisibility(node) {
        return this.activeTab.getComputedVisibility(node);
    }
    getJsValue(path, options) {
        return this.activeTab.getJsValue(path, options);
    }
    // @deprecated 2021-04-30: Replaced with getComputedVisibility
    async isElementVisible(element) {
        return await this.getComputedVisibility(element).then(x => x.isVisible);
    }
    async pause() {
        const session = await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
        await session.pause();
    }
    querySelector(selector) {
        return this.activeTab.querySelector(selector);
    }
    querySelectorAll(selector) {
        return this.activeTab.querySelectorAll(selector);
    }
    xpathSelector(xpath, orderedNodeResults = false) {
        return this.activeTab.xpathSelector(xpath, orderedNodeResults);
    }
    xpathSelectorAll(xpath, orderedNodeResults = false) {
        return this.activeTab.xpathSelectorAll(xpath, orderedNodeResults);
    }
    takeScreenshot(options) {
        return this.activeTab.takeScreenshot(options);
    }
    waitForPaintingStable(options) {
        return this.activeTab.waitForPaintingStable(options);
    }
    waitForResource(filter, options) {
        return this.activeTab.waitForResource(filter, options);
    }
    waitForResources(filter, options) {
        return this.activeTab.waitForResources(filter, options);
    }
    waitForElement(element, options) {
        return this.activeTab.waitForElement(element, options);
    }
    waitForFileChooser(options) {
        return this.activeTab.waitForFileChooser(options);
    }
    waitForLocation(trigger, options) {
        return this.activeTab.waitForLocation(trigger, options);
    }
    waitForLoad(status, options) {
        return this.activeTab.waitForLoad(status, options);
    }
    waitForMillis(millis) {
        return this.activeTab.waitForMillis(millis);
    }
    async waitForState(state, options) {
        return await this.activeTab.waitForState(state, options);
    }
    async validateState(state) {
        return await this.activeTab.validateState(state);
    }
    async flowCommand(commandFn, optionsOrExitState) {
        return await this.activeTab.flowCommand(commandFn, optionsOrExitState);
    }
    async registerFlowHandler(name, state, handlerCallbackFn) {
        return await this.activeTab.registerFlowHandler(name, state, handlerCallbackFn);
    }
    async triggerFlowHandlers() {
        return await this.activeTab.triggerFlowHandlers();
    }
    toJSON() {
        // return empty so we can avoid infinite "stringifying" in the test runner
        return {
            type: this.constructor.name,
        };
    }
    /// EVENTS
    async addEventListener(eventType, listenerFn, options) {
        if (eventType === 'connected') {
            __classPrivateFieldGet(this, _Hero_directEventEmitter, "f").addListener(eventType, listenerFn);
            return;
        }
        return await super.addEventListener(eventType, listenerFn, options);
    }
    on(eventType, listenerFn, options) {
        if (eventType === 'connected') {
            __classPrivateFieldGet(this, _Hero_directEventEmitter, "f").on(eventType, listenerFn);
            return Promise.resolve();
        }
        return super.on(eventType, listenerFn, options);
    }
    once(eventType, listenerFn, options) {
        if (eventType === 'connected') {
            __classPrivateFieldGet(this, _Hero_directEventEmitter, "f").once(eventType, listenerFn);
            return Promise.resolve();
        }
        return super.once(eventType, listenerFn, options);
    }
    off(eventType, listenerFn) {
        if (eventType === 'connected') {
            __classPrivateFieldGet(this, _Hero_directEventEmitter, "f").off(eventType, listenerFn);
            return Promise.resolve();
        }
        return super.off(eventType, listenerFn);
    }
    async removeEventListener(eventType, listenerFn) {
        if (eventType === 'connected') {
            __classPrivateFieldGet(this, _Hero_directEventEmitter, "f").removeListener(eventType, listenerFn);
            return;
        }
        return await super.removeEventListener(eventType, listenerFn);
    }
    async connect() {
        await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
    }
}
_Hero_closeSession = async function _Hero_closeSession() {
    let failure;
    try {
        const session = await __classPrivateFieldGet(this, _Hero_coreSessionPromise, "f");
        if (session instanceof CoreSession_1.default) {
            try {
                await session.close();
            }
            finally {
                __classPrivateFieldGet(this, _Hero_upstreamProxyLease, "f")?.close();
            }
        }
    }
    catch (error) {
        if (!(error instanceof DisconnectedError_1.default))
            failure = error;
    }
    if (__classPrivateFieldGet(this, _Hero_didAutoCreateConnection, "f")) {
        try {
            await __classPrivateFieldGet(this, _Hero_connectionToCore, "f").disconnect();
        }
        catch (error) {
            if (!(error instanceof DisconnectedError_1.default))
                failure ??= error;
        }
    }
    if (failure)
        throw failure;
}, _Hero_getCoreSessionOrReject = function _Hero_getCoreSessionOrReject() {
    if (!__classPrivateFieldGet(this, _Hero_coreSessionPromise, "f")) {
        if (__classPrivateFieldGet(this, _Hero_isClosingPromise, "f"))
            return Promise.reject(new IPendingWaitEvent_1.CanceledPromiseError('Hero has been closed'));
        __classPrivateFieldSet(this, _Hero_coreSessionPromise, __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_leaseUpstreamProxy).call(this)
            .then(() => __classPrivateFieldGet(this, _Hero_connectionToCore, "f").createSession(__classPrivateFieldGet(this, _Hero_options, "f"), __classPrivateFieldGet(this, _Hero_callsiteLocator, "f"), __classPrivateFieldGet(this, _Hero_lifetime, "f").signal))
            .then(async (session) => {
            if (!session)
                throw new IPendingWaitEvent_1.CanceledPromiseError('No connection to Hero Core established.');
            try {
                __classPrivateFieldGet(this, _Hero_lifetime, "f").signal.throwIfAborted();
                __classPrivateFieldGet(this, _Hero_upstreamProxyLease, "f")?.onSessionCreated(session);
                __classPrivateFieldSet(this, _Hero_connected, true, "f");
                session.once('close', () => {
                    clearTimeout(__classPrivateFieldGet(this, _Hero_timeout, "f"));
                    __classPrivateFieldSet(this, _Hero_connected, false, "f");
                    __classPrivateFieldGet(this, _Hero_upstreamProxyLease, "f")?.close();
                });
                __classPrivateFieldGet(this, _Hero_directEventEmitter, "f").emit('connected');
                return session;
            }
            catch (error) {
                __classPrivateFieldSet(this, _Hero_connected, false, "f");
                await session.close(true).catch(() => null);
                throw error;
            }
        })
            .catch(err => {
            const error = err instanceof Error ? err : new Error(String(err));
            clearTimeout(__classPrivateFieldGet(this, _Hero_timeout, "f"));
            __classPrivateFieldGet(this, _Hero_upstreamProxyLease, "f")?.onSessionFailed(error);
            return error;
        }), "f");
        if (__classPrivateFieldGet(this, _Hero_options, "f").mode === 'browserless') {
            __classPrivateFieldSet(this, _Hero_tabs, [], "f");
        }
        else {
            const coreTab = __classPrivateFieldGet(this, _Hero_coreSessionPromise, "f")
                .then(x => {
                if (x instanceof Error)
                    throw x;
                if (!x)
                    throw new IPendingWaitEvent_1.CanceledPromiseError('No connection to Hero Core established.');
                return x.firstTab;
            })
                .catch(err => err);
            __classPrivateFieldSet(this, _Hero_activeTab, (0, Tab_1.createTab)(this, coreTab, __classPrivateFieldGet(this, _Hero_callsiteLocator, "f")), "f");
            __classPrivateFieldSet(this, _Hero_tabs, [__classPrivateFieldGet(this, _Hero_activeTab, "f")], "f");
        }
    }
    return __classPrivateFieldGet(this, _Hero_coreSessionPromise, "f").then(coreSession => {
        __classPrivateFieldGet(this, _Hero_lifetime, "f").signal.throwIfAborted();
        if (coreSession instanceof CoreSession_1.default)
            return coreSession;
        // core disconnected before the session was created
        if (coreSession === null) {
            throw new IPendingWaitEvent_1.CanceledPromiseError('No connection to Hero Core established.');
        }
        throw coreSession;
    });
}, _Hero_leaseUpstreamProxy = async function _Hero_leaseUpstreamProxy() {
    const { signal } = __classPrivateFieldGet(this, _Hero_lifetime, "f");
    signal.throwIfAborted();
    if (!__classPrivateFieldGet(this, _Hero_upstreamProxyRequest, "f"))
        return;
    const { pool, tags, stickyKey } = __classPrivateFieldGet(this, _Hero_upstreamProxyRequest, "f");
    // Third-party providers may ignore cancellation. Return any late lease
    // without letting the pending acquire hold up close().
    const pending = new Resolvable_1.default();
    const cancel = () => pending.reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    try {
        void pool
            .acquire({ tags, stickyKey, signal })
            .then(acquired => {
            if (pending.isResolved)
                acquired.release();
            else
                pending.resolve(acquired);
        })
            .catch(pending.reject);
        const lease = await pending;
        if (signal.aborted) {
            lease.release();
            throw signal.reason;
        }
        __classPrivateFieldSet(this, _Hero_upstreamProxyLease, new HeroProxyLease(lease), "f");
        __classPrivateFieldGet(this, _Hero_options, "f").upstreamProxyUrl = lease.url;
        if (lease.exitCheck)
            __classPrivateFieldGet(this, _Hero_options, "f").upstreamProxyExitCheck = lease.exitCheck;
    }
    finally {
        signal.removeEventListener('abort', cancel);
    }
}, _Hero_sendToActiveTab = async function _Hero_sendToActiveTab(toPluginId, ...args) {
    const coreSession = await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
    const tabId = await __classPrivateFieldGet(this, _Hero_activeTab, "f").tabId;
    const coreTab = coreSession.tabsById.get(tabId);
    if (!coreTab)
        throw new Error(`Tab ${tabId} is not open in this session`);
    return coreTab.commandQueue.run('Tab.runPluginCommand', toPluginId, args);
}, _Hero_refreshedTabs = async function _Hero_refreshedTabs() {
    const session = await __classPrivateFieldGet(this, _Hero_instances, "m", _Hero_getCoreSessionOrReject).call(this);
    const coreTabs = await session.getTabs();
    const wrappers = [...__classPrivateFieldGet(this, _Hero_tabs, "f")];
    const tabIds = await Promise.all(wrappers.map(x => x.tabId));
    const live = new Set(coreTabs.map(x => x.tabId));
    __classPrivateFieldSet(this, _Hero_tabs, __classPrivateFieldGet(this, _Hero_tabs, "f").filter(tab => !wrappers.includes(tab) || live.has(tabIds[wrappers.indexOf(tab)])), "f");
    for (const coreTab of coreTabs) {
        const hasTab = tabIds.includes(coreTab.tabId);
        if (!hasTab) {
            const tab = (0, Tab_1.createTab)(this, Promise.resolve(coreTab), __classPrivateFieldGet(this, _Hero_callsiteLocator, "f"));
            __classPrivateFieldGet(this, _Hero_tabs, "f").push(tab);
        }
    }
    if (!__classPrivateFieldGet(this, _Hero_tabs, "f").includes(__classPrivateFieldGet(this, _Hero_activeTab, "f")) && __classPrivateFieldGet(this, _Hero_tabs, "f").length)
        __classPrivateFieldSet(this, _Hero_activeTab, __classPrivateFieldGet(this, _Hero_tabs, "f")[0], "f");
    return __classPrivateFieldGet(this, _Hero_tabs, "f");
};
Hero.defaults = {
    blockedResourceTypes: [ITabOptions_1.BlockedResourceType.None],
    shutdownOnProcessSignals: true,
};
exports.default = Hero;
(0, addGlobalInstance_1.default)(Hero);
async function getCoreFrameForInteractions(interactions) {
    let selected;
    for (const interaction of interactions) {
        if (typeof interaction !== 'object')
            continue;
        for (const element of Object.values(interaction)) {
            const target = element && typeof element === 'object' && 'element' in element ? element.element : element;
            const coreFrame = await (0, FrameEnvironment_1.getCoreFrameEnvironmentForPosition)(target);
            if (!coreFrame)
                continue;
            if (selected && selected !== coreFrame) {
                throw new Error('Interaction targets must belong to the same frame');
            }
            selected = coreFrame;
        }
    }
    return selected;
}
function toProxyPoolOptions(option) {
    if (typeof option.acquire === 'function') {
        return { pool: option };
    }
    if (typeof option.pool?.acquire === 'function') {
        return option;
    }
    throw new TypeError('upstreamProxyUrl must be a url, a proxy pool, or { pool, tags?, stickyKey? }.');
}
/**
 * A session's lease on a pool proxy. Reports proxy failures by itself (at most one per session), and
 * reports "ok" when the session closes if nothing else was reported.
 */
class HeroProxyLease {
    get url() {
        return this.lease.url;
    }
    get name() {
        return this.lease.name;
    }
    get tags() {
        return this.lease.tags;
    }
    get exitCheck() {
        return this.lease.exitCheck;
    }
    constructor(lease) {
        this.lease = lease;
        _HeroProxyLease_hasReported.set(this, false);
        _HeroProxyLease_isClosed.set(this, false);
    }
    report(outcome) {
        __classPrivateFieldSet(this, _HeroProxyLease_hasReported, true, "f");
        this.lease.report(outcome);
    }
    release() {
        this.close();
    }
    onSessionCreated(session) {
        if (this.lease.exitCheck)
            this.lease.exitVerified?.();
        session.emitter.on('command-error', (_command, error) => {
            if (__classPrivateFieldGet(this, _HeroProxyLease_isClosed, "f") || __classPrivateFieldGet(this, _HeroProxyLease_hasReported, "f"))
                return;
            const outcome = getProxyOutcomeForError(error);
            if (outcome)
                this.report(outcome);
        });
    }
    onSessionFailed(error) {
        if (__classPrivateFieldGet(this, _HeroProxyLease_isClosed, "f"))
            return;
        const outcome = getProxyOutcomeForError(error);
        __classPrivateFieldSet(this, _HeroProxyLease_isClosed, true, "f");
        try {
            if (outcome)
                this.report(outcome);
        }
        finally {
            this.lease.release();
        }
    }
    close() {
        if (__classPrivateFieldGet(this, _HeroProxyLease_isClosed, "f"))
            return;
        __classPrivateFieldSet(this, _HeroProxyLease_isClosed, true, "f");
        if (!__classPrivateFieldGet(this, _HeroProxyLease_hasReported, "f"))
            this.report('ok');
        this.lease.release();
    }
    toJSON() {
        return { name: this.name, tags: this.tags };
    }
    [(_HeroProxyLease_hasReported = new WeakMap(), _HeroProxyLease_isClosed = new WeakMap(), util_1.inspect.custom)]() {
        return `ProxyLease { name: ${JSON.stringify(this.name)} }`;
    }
}
function getProxyOutcomeForError(error) {
    if ((0, UpstreamProxyErrors_1.isUpstreamProxyConnectError)(error))
        return 'proxy-error';
    if ((0, UpstreamProxyErrors_1.isUpstreamProxyExitError)(error)) {
        return error.reason === 'lookup-failed' ? 'proxy-error' : 'exit-mismatch';
    }
    return null;
}
//# sourceMappingURL=Hero.js.map