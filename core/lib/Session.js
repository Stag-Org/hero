"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const nanoid_1 = require("nanoid");
const Logger_1 = __importStar(require("@stag-org/commons/lib/Logger"));
const Callsite_1 = __importDefault(require("@stag-org/commons/lib/Callsite"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const Tab_1 = __importDefault(require("./Tab"));
const UserProfile_1 = __importDefault(require("./UserProfile"));
const InjectedScripts_1 = __importDefault(require("./InjectedScripts"));
const CommandRecorder_1 = __importDefault(require("./CommandRecorder"));
const CorePlugins_1 = __importDefault(require("./CorePlugins"));
const index_1 = __importDefault(require("../index"));
const Commands_1 = __importDefault(require("./Commands"));
const env_1 = __importDefault(require("../env"));
const DetachedAssets_1 = __importDefault(require("./DetachedAssets"));
const SessionIds_1 = require("./SessionIds");
const redactSecrets_1 = require("./redactSecrets");
const SessionTokens_1 = require("./SessionTokens");
const DirectRequests_1 = __importDefault(require("./DirectRequests"));
const { version } = require('../package.json');
const { log } = (0, Logger_1.default)(module);
// Session options that choose what Core launches and how. Core takes them from a client only when the client is the
// program that runs Core (a trusted connection) or the operator sets HeroCore.allowClientLaunchOptions, and they
// cannot change once the session has started.
const launchOptionKeys = [
    'browserEngine',
    'executablePath',
    'launchArguments',
    'proxyPort',
    'noChromeSandbox',
    'useRemoteDebuggingPort',
    'allowExternalDriver',
];
// Older custom registries provide get() but no matching reader release.
function acquireReader(registry, id, path) {
    return registry.release ? registry.retain(id, path) : registry.get(id, path);
}
function normalizeBooleanOptions(options) {
    for (const key of Object.keys(options)) {
        if (key === 'showChrome' ||
            key === 'showChromeAlive' ||
            key === 'showChromeInteractions' ||
            key === 'pageConsole' ||
            key === 'pageErrors' ||
            key === 'sessionKeepAlive' ||
            key === 'sessionPersistence') {
            const v = options[key];
            if (typeof v === 'string') {
                options[key] = Boolean(JSON.parse(v.toLowerCase()));
            }
        }
    }
}
function definedOptions(options) {
    return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
}
function assertNoLaunchOptions(options, isTrustedClient) {
    if (isTrustedClient || index_1.default.allowClientLaunchOptions)
        return;
    for (const key of launchOptionKeys) {
        const value = options[key];
        if (value === undefined || value === null || value === false)
            continue;
        throw new Error(`Core does not take the ${key} option from a client, because it chooses how Core launches Chrome. An operator can allow it with HeroCore.allowClientLaunchOptions = true or ULX_ALLOW_CLIENT_LAUNCH_OPTIONS=true, and a script that runs Core in its own process can add its connection with { trusted: true }.`);
    }
}
class Session extends eventUtils_1.TypedEventEmitter {
    get browserEngine() {
        return this.emulationProfile.browserEngine;
    }
    get userProfile() {
        return this.options.userProfile;
    }
    get mode() {
        return this.options.mode;
    }
    get viewport() {
        return this.emulationProfile.viewport;
    }
    get mitmRequestSession() {
        return this.agent.mitmRequestSession;
    }
    get resources() {
        return this.requireBrowserContext().resources;
    }
    get websocketMessages() {
        return this.requireBrowserContext().websocketMessages;
    }
    get isClosing() {
        return this._isClosing;
    }
    get emulationProfile() {
        return this.agent?.emulationProfile;
    }
    get sessionRegistry() {
        return this.core.sessionRegistry;
    }
    constructor(options, core, 
    // the client is the program that runs Core (see ConnectionToHeroClient.isTrusted)
    isTrustedClient = false, sessionToken = (0, SessionTokens_1.createSessionToken)()) {
        super();
        this.options = options;
        this.core = core;
        this.closedTabResults = [];
        this.forwardedKeepAliveIds = new Set();
        this.tabsById = new Map();
        this.awaitedEventEmitter = new eventUtils_1.TypedEventEmitter();
        // other sessions whose data this session may read (eg, the session it resumes or replays), by id, with the
        // sessionTokenHash of the database that was checked
        this.readableSessionIds = new Map();
        this.hasLoadedUserProfile = false;
        this._isClosing = false;
        this.isResettingState = false;
        this.events = new EventSubscriber_1.default();
        if (core.isClosing)
            throw new Error('Cannot create a session on a closed Core');
        this.sessionToken = sessionToken;
        this.sessionTokenHash = (0, SessionTokens_1.hashSessionToken)(sessionToken);
        normalizeBooleanOptions(options);
        options.sessionPersistence ??= core.options.disableSessionPersistence !== true;
        assertNoLaunchOptions(options, isTrustedClient);
        if (options.extensions?.length) {
            options.extensions = core.resolveExtensionPaths(options.extensions);
        }
        else {
            delete options.extensions;
        }
        // check the directory before the id is taken: a refused directory must not leave the id in use
        if (options.sessionDbDirectory) {
            options.sessionDbDirectory = core.resolveSessionDbDirectory(options.sessionDbDirectory);
            Fs.mkdirSync(options.sessionDbDirectory, { recursive: true });
        }
        this.createdTime = Date.now();
        this.id = this.assignId(options.sessionId);
        try {
            const customPath = options.sessionDbDirectory
                ? Path.join(options.sessionDbDirectory, `${this.id}.db`)
                : undefined;
            this.db = this.sessionRegistry.create(this.id, customPath);
            this.commands = new Commands_1.default(this.db);
            this.logger = log.createChild(module, { sessionId: this.id });
            if (options.sessionName)
                Logger_1.loggerSessionIdNames.set(this.id, options.sessionName);
            this.logSubscriptionId = Logger_1.LogEvents.subscribe(this.recordLog.bind(this));
            this.activateAgent(options);
        }
        catch (error) {
            // a half-built session must not keep its id, log subscription, database or pool agent
            this.releaseUnstartedSession();
            throw error;
        }
    }
    getSummary() {
        const results = [
            ...this.closedTabResults,
            ...[...this.tabsById.values()].flatMap(tab => tab.challenges?.results ?? []),
        ];
        const count = (outcome) => results.filter(x => x.outcome === outcome).length;
        let upstreamProxy;
        if (this.options.upstreamProxyUrl) {
            try {
                const url = new URL(this.options.upstreamProxyUrl);
                upstreamProxy = `${url.protocol}//${url.host}`;
            }
            catch {
                upstreamProxy = undefined;
            }
        }
        return {
            id: this.id,
            options: { ...this.options },
            challenges: {
                total: results.length,
                passed: count('passed'),
                failed: count('failed'),
                timeout: count('timeout'),
                userAgentString: this.emulationProfile?.userAgentOption?.string,
                upstreamProxy,
                results,
            },
        };
    }
    isAllowedCommand(method) {
        return this.commandRecorder.fnNames.has(method) || method === 'recordOutput';
    }
    shouldWaitForCommandLock(method) {
        return method !== 'resumeCommands' && method !== 'close' && method !== 'flush';
    }
    getTab(id) {
        return this.tabsById.get(id);
    }
    newTab() {
        return this.createTab();
    }
    getTabs() {
        return Promise.resolve([...this.tabsById.values()].filter(x => !x.isClosing));
    }
    flush() {
        this.logger.info('SessionFlushing');
        return Promise.resolve();
    }
    getHeroMeta() {
        return Promise.resolve(this.db.session.getHeroMeta());
    }
    setSnippet(key, value, timestamp) {
        // setSnippet runs as a command, so there is a last command id
        const asset = this.db.snippets.insert(key, value, timestamp, this.commands.lastId);
        this.emit('collected-asset', { type: 'snippet', asset });
        return Promise.resolve();
    }
    async getCollectedAssetNames(fromSessionId) {
        return this.readAssets(fromSessionId, db => DetachedAssets_1.default.getNames(db));
    }
    async getSnippets(fromSessionId, name) {
        return this.readAssets(fromSessionId, db => DetachedAssets_1.default.getSnippets(db, name));
    }
    async getDetachedResources(fromSessionId, name) {
        return this.readAssets(fromSessionId, db => DetachedAssets_1.default.getResources(db, name));
    }
    async getDetachedElements(fromSessionId, name) {
        if (!fromSessionId || fromSessionId === this.id) {
            for (const tab of this.tabsById.values())
                await tab.pendingCollects();
        }
        return this.readAssets(fromSessionId || this.id, db => DetachedAssets_1.default.getElements(db, name));
    }
    async readAssets(id, read) {
        if (id === this.id)
            return read(this.db);
        const registry = this.sessionRegistry;
        const db = await acquireReader(registry, id, this.getCustomSessionPath(id));
        try {
            return await read(db);
        }
        finally {
            await registry.release?.(db);
        }
    }
    /** The path the session reads another session's database from, when it is not in Core's default directory. */
    getCustomSessionPath(sessionId) {
        return this.options.sessionDbDirectory
            ? Path.join(this.options.sessionDbDirectory, `${sessionId}.db`)
            : undefined;
    }
    /**
     * Send an HTTP request with this session's identity (TLS, HTTP/2 settings, headers, cookies, proxy) and no tab.
     * Works with and without a browser (mode: 'browserless').
     */
    async request(url, init) {
        this.directRequests ??= new DirectRequests_1.default(this);
        return await this.directRequests.request(url, init);
    }
    /**
     * The browser-level DevTools WebSocket URL of a session created with `allowExternalDriver` (#55),
     * for Patchright's `chromium.connectOverCDP` or Puppeteer's `connect`. Chrome binds it to 127.0.0.1.
     */
    async getCdpEndpoint() {
        if (!this.options.allowExternalDriver) {
            throw new Error('Create the session with `allowExternalDriver: true` to get its CDP endpoint.');
        }
        if (this.mode === 'browserless') {
            throw new Error('A browserless session has no browser to drive.');
        }
        const endpoint = await this.browserContext?.browser.remoteDebuggingUrl;
        if (!endpoint)
            throw new Error("This session's browser has no debugging port.");
        return endpoint;
    }
    async openBrowser() {
        if (this.mode === 'browserless') {
            // no browser, but the same network setup: proxy exit check, timezone and locale from the exit IP
            await this.agent.openHttpOnly();
            this.listenForNetworkEvents();
            this.db.session.updateConfiguration(this.getConfiguration());
            return;
        }
        const agent = this.agent;
        const browserContext = await agent.open();
        this.browserContext = browserContext;
        this.events.on(browserContext.devtoolsSessionLogger, 'devtools-message', this.onDevtoolsMessage.bind(this), true);
        if (this.userProfile) {
            await UserProfile_1.default.installCookies(this);
        }
        agent.plugins.hook({
            onNewPage: async (page) => {
                await Promise.all([
                    InjectedScripts_1.default.install(page, this.options.showChromeInteractions),
                    // the Console domain this needs can get a session detected, so it's on only when asked for
                    this.options.pageConsole === true ? page.relayConsoleMessages() : undefined,
                ]);
            },
            onNewFrameProcess: frame => frame.page
                ? InjectedScripts_1.default.install(frame.page, this.options.showChromeInteractions, frame.devtoolsSession)
                : Promise.resolve(),
        });
        this.listenForNetworkEvents();
        const resources = browserContext.resources;
        this.events.on(resources, 'change', this.onResource.bind(this));
        this.events.on(resources, 'cookie-change', this.onCookieChange.bind(this));
        this.events.on(resources, 'merge', this.onResourceNeedsMerge.bind(this));
        this.events.on(resources, 'browser-loaded', this.onBrowserLoadedResource.bind(this));
        this.events.on(resources, 'browser-requested', this.onBrowserRequestedResource.bind(this));
        this.events.on(this.websocketMessages, 'new', this.onWebsocketMessage.bind(this));
        agent.mitmRequestSession.respondWithHttpErrorStacks =
            this.mode === 'development' && this.options.showChromeInteractions === true;
        if (this.options.upstreamProxyIpMask) {
            this.db.session.updateConfiguration(this.getConfiguration());
        }
    }
    exportUserProfile() {
        return UserProfile_1.default.export(this);
    }
    /** Resolves null in browserless mode, which has no browser to open a tab in. */
    async createTab() {
        if (this.mode === 'browserless')
            return null;
        const browserContext = this.requireBrowserContext();
        let page;
        // if first tab, install session storage
        if (!this.hasLoadedUserProfile &&
            Object.values(this.userProfile?.storage ?? {}).some(x => x.indexedDB.length || x.sessionStorage.length || x.localStorage.length)) {
            page = await browserContext.newPage({
                groupName: 'session',
                runPageScripts: false,
                enableDomStorageTracker: false,
            });
            await UserProfile_1.default.installStorage(this, page);
            this.hasLoadedUserProfile = true;
        }
        else {
            page = await browserContext.newPage({
                groupName: 'session',
            });
        }
        const first = this.tabsById.size === 0;
        const tab = Tab_1.default.create(this, page);
        this.recordTab(tab);
        this.registerTab(tab);
        await tab.isReady;
        if (first)
            this.db.session.updateConfiguration(this.getConfiguration());
        return tab;
    }
    getLastActiveTab() {
        if (!this.commands)
            return null;
        for (let idx = this.commands.history.length - 1; idx >= 0; idx -= 1) {
            const command = this.commands.history[idx];
            if (command.tabId) {
                const tab = this.tabsById.get(command.tabId);
                if (tab && !tab.isClosing)
                    return tab;
            }
        }
        // if there are open tabs, send these as next option
        for (const tab of this.tabsById.values()) {
            if (!tab.isClosing)
                return tab;
        }
        return null;
    }
    async resetStorage() {
        const securityOrigins = new Set();
        this.isResettingState = true;
        try {
            for (const tab of this.tabsById.values()) {
                const clearPromises = [];
                for (const frame of tab.frameEnvironmentsById.values()) {
                    const origin = frame.frame.securityOrigin;
                    if (!securityOrigins.has(origin)) {
                        const promise = tab.page.devtoolsSession
                            .send('Storage.clearDataForOrigin', {
                            origin,
                            storageTypes: 'all',
                        })
                            .catch(err => err);
                        clearPromises.push(promise);
                        securityOrigins.add(origin);
                    }
                }
                await Promise.all(clearPromises);
                await tab.close();
            }
            // after we're all the way cleared, install user profile again
            if (this.userProfile) {
                await UserProfile_1.default.installCookies(this);
            }
            // pop a new tab on
            await this.createTab();
        }
        finally {
            this.isResettingState = false;
        }
    }
    async closeTabs() {
        try {
            const promises = [];
            for (const tab of this.tabsById.values()) {
                promises.push(tab.close());
            }
            await Promise.allSettled(promises);
        }
        catch (error) {
            this.logger.warn('Session.CloseTabsError', { error });
        }
    }
    /** Concurrent callers wait for the same finalization, including registry cleanup. */
    async close(force = false) {
        if (this.finalization) {
            await this.finalization;
            return;
        }
        // if this session is set to keep alive and core isn't closing
        if (!force &&
            this.options.sessionKeepAlive &&
            !this.core.isClosing &&
            !this.commands.requiresScriptRestart) {
            return await this.keepAlive();
        }
        this._isClosing = true;
        const owned = Session.owned.get(this.core);
        // Publish the promise before invoking hooks. The recorder itself is disposed
        // before registry cleanup, so subsequent closes must bypass it.
        this.finalization = Promise.resolve()
            .then(() => this.finalizeSession())
            .finally(() => owned?.delete(this));
        this.close = async () => {
            await this.finalization;
            return undefined;
        };
        await this.finalization;
    }
    static async closeForCore(core) {
        const sessions = [...(this.owned.get(core) ?? [])];
        const results = await Promise.allSettled(sessions.map(session => session.finalization ?? session.close(true)));
        return results.flatMap(r => (r.status === 'rejected' ? [r.reason] : []));
    }
    async finalizeSession() {
        this.commands.cancelPausedCommands();
        let hookFailure;
        try {
            await this.willClose();
        }
        catch (error) {
            hookFailure = { error };
        }
        this.awaitedEventEmitter.emit('close');
        this.emit('closing');
        const start = this.logger.info('Session.Closing');
        await this.closeTabs().catch(() => null);
        await this.agent?.close()?.catch(() => null);
        this.logger.stats('Session.Closed', {
            parentLogId: start,
        });
        const closedEvent = {};
        try {
            this.emit('closed', closedEvent);
            await closedEvent.waitForPromise;
        }
        catch (error) {
            this.logger.warn('Session.closeError', { error });
        }
        this.events.close();
        try {
            this.commandRecorder.finishSessionClose(hookFailure?.error);
        }
        catch (error) {
            this.logger.warn('Session.closeCommandError', { error });
        }
        this.commandRecorder.cleanup();
        this.plugins.cleanup();
        try {
            // should go last so we can capture logs
            this.db.session.close(Date.now());
            this.db.flush();
        }
        catch (error) {
            this.logger.warn('Session.closeDbSessionError', { error });
        }
        // NOTE: need to get sessionRegistry before cleaning up!
        const sessionRegistry = this.sessionRegistry;
        this.cleanup();
        this.removeAllListeners();
        try {
            await sessionRegistry.close(this.id, this.options.sessionPersistence === false, this.db.path);
        }
        catch {
            /* no-op */
        }
        const databasePath = this.db.path;
        Session.events.emit('closed', { id: this.id, databasePath });
        delete Session.byId[this.id];
        Logger_1.LogEvents.unsubscribe(this.logSubscriptionId);
        Logger_1.loggerSessionIdNames.delete(this.id);
        if (hookFailure)
            throw hookFailure.error;
    }
    addRemoteEventListener(type, emitFn) {
        const listener = this.commands.observeRemoteEvents(type, emitFn);
        this.awaitedEventEmitter.on(type, listener.listenFn);
        return Promise.resolve({ listenerId: listener.id });
    }
    removeRemoteEventListener(listenerId) {
        const details = this.commands.takeRemoteEventListener(listenerId);
        if (!details)
            return Promise.resolve();
        this.awaitedEventEmitter.off(details.type, details.listenFn);
        return Promise.resolve();
    }
    recordOutput(...changes) {
        for (const change of changes) {
            this.db.output.insert(change);
        }
        this.emit('output', { changes });
        return Promise.resolve();
    }
    pauseCommands() {
        this.commands.pause();
        return Promise.resolve();
    }
    resumeCommands() {
        this.commands.resume();
        return Promise.resolve();
    }
    /** The session's browser context. Throws for a browserless session or one whose browser is not open. */
    requireBrowserContext() {
        if (!this.browserContext) {
            throw new Error(this.mode === 'browserless'
                ? 'A browserless session has no browser.'
                : "This session's browser is not open.");
        }
        return this.browserContext;
    }
    assignId(sessionId) {
        if (sessionId) {
            if (Session.byId[sessionId]) {
                throw new Error('The pre-provided sessionId is already in use.');
            }
            // make sure this is a valid sessionId
            (0, SessionIds_1.assertValidSessionId)(sessionId);
        }
        sessionId ??= (0, nanoid_1.nanoid)();
        const owned = Session.owned.get(this.core) ?? new Set();
        owned.add(this);
        Session.owned.set(this.core, owned);
        Session.byId[sessionId] = this;
        return sessionId;
    }
    activateAgent(options) {
        const providedOptions = { ...options };
        // set default script instance if not provided
        options.scriptInvocationMeta ??= {
            version,
            productId: 'Hero',
            workingDirectory: process.cwd(),
            entrypoint: Callsite_1.default.getEntrypoint(),
        };
        // add env vars
        // an explicit showChrome or displayMode wins over the environment's ULX_DISPLAY_MODE
        if (options.showChrome === undefined)
            options.displayMode ??= env_1.default.displayMode;
        options.showChrome ??= env_1.default.showChrome;
        options.noChromeSandbox ??= env_1.default.noChromeSandbox;
        options.disableGpu ??= env_1.default.disableGpu;
        options.disableMitm ??= env_1.default.disableMitm;
        // another CDP client only sees Chrome's default context, so the session must live there (#55)
        if (options.allowExternalDriver)
            options.disableIncognito = true;
        Session.events.emit('new', { session: this });
        // if no settings for chrome visibility, default to headless. showChrome is the same as "headed".
        if (options.displayMode === 'headed')
            options.showChrome ??= true;
        options.showChrome ??= false;
        options.showChromeInteractions ??= options.showChrome;
        const { userProfile, userAgent } = options;
        // a userAgent that isn't the profile's own replaces it (eg, to update the browser version)
        const isProfileUserAgent = !userAgent ||
            userAgent === userProfile?.userAgentString ||
            userAgent === userProfile?.userAgent?.string;
        const customEmulatorConfig = {
            userAgentSelector: userAgent ?? userProfile?.userAgentString,
        };
        if (userProfile) {
            options.locale ??= userProfile.locale;
            options.timezoneId ??= userProfile.timezoneId;
            options.geolocation ??= userProfile.geolocation;
            options.viewport ??= userProfile.deviceProfile?.viewport;
        }
        this.agent = this.core.pool.createAgent({
            options,
            // a client's browserEngine passed assertNoLaunchOptions only from a trusted client or with the operator's switch
            browserEngine: options.browserEngine,
            customEmulatorConfig,
            logger: this.logger,
            deviceProfile: userProfile?.deviceProfile,
            id: this.id,
            commandMarker: this.commands,
            userAgentOption: isProfileUserAgent ? userProfile?.userAgent : undefined,
            plugins: options.unblockedPlugins,
            pluginConfigs: options.pluginConfigs,
        });
        this.plugins = new CorePlugins_1.default(this.agent, {
            corePluginPaths: options.corePluginPaths,
            dependencyMap: options.dependencyMap,
            getSessionSummary: this.getSummary.bind(this),
            pluginConfigs: options.pluginConfigs,
            dataDir: this.core.dataDir,
        }, this.core.corePluginsById);
        // should come after plugins can initiate
        this.recordSession(providedOptions);
        this.commandRecorder = new CommandRecorder_1.default(this, this, undefined, undefined, [
            this.setSnippet,
            this.getSnippets,
            this.getDetachedElements,
            this.getDetachedResources,
            this.getCollectedAssetNames,
            this.close,
            this.flush,
            this.exportUserProfile,
            this.newTab,
            this.getTabs,
            this.getHeroMeta,
            this.getCdpEndpoint,
            this.request,
            this.addRemoteEventListener,
            this.removeRemoteEventListener,
            this.pauseCommands,
            this.resumeCommands,
        ]);
    }
    async willClose() {
        const willCloseEvent = {};
        this.emit('will-close', willCloseEvent);
        await willCloseEvent.waitForPromise;
    }
    async keepAlive() {
        await this.willClose();
        const result = {
            didKeepAlive: true,
            message: `This session has the "sessionKeepAlive" variable active. Your Chrome session will remain open until you terminate this Hero instance.`,
        };
        for (const tab of this.tabsById.values()) {
            await tab.flushDomChanges();
        }
        // give listeners a chance to modify message before publishing to clients
        this.emit('kept-alive', result);
        return result;
    }
    async resume(options, isTrustedClient) {
        // the same checks as the options of a new session
        assertNoLaunchOptions(options, isTrustedClient);
        if (options.sessionDbDirectory) {
            options.sessionDbDirectory = this.core.resolveSessionDbDirectory(options.sessionDbDirectory);
        }
        if (options.resumeSessionStartLocation === 'sessionStart') {
            await this.resetStorage();
            // create a new tab
        }
        // the browser is already running, so the options it was launched with keep their values
        normalizeBooleanOptions(options);
        const resumeOptions = { ...definedOptions(options) };
        for (const key of launchOptionKeys)
            delete resumeOptions[key];
        for (const key of ['blockedResourceTypes', 'blockedResourceUrls', 'interceptedResources']) {
            if (resumeOptions[key] === undefined)
                delete resumeOptions[key];
        }
        Object.assign(this.options, resumeOptions);
        for (const tab of this.tabsById.values()) {
            if (tab.isClosing)
                continue;
            if (options.blockedResourceTypes)
                await tab.setBlockedResourceTypes(options.blockedResourceTypes);
            if (options.blockedResourceUrls)
                tab.setBlockedResourceUrls(options.blockedResourceUrls);
            if (options.interceptedResources)
                tab.setInterceptedResources(options.interceptedResources);
        }
        this.commands.presetMeta = null;
        this.emit('resumed');
    }
    releaseUnstartedSession() {
        Session.owned.get(this.core)?.delete(this);
        delete Session.byId[this.id];
        if (this.logSubscriptionId !== undefined)
            Logger_1.LogEvents.unsubscribe(this.logSubscriptionId);
        Logger_1.loggerSessionIdNames.delete(this.id);
        void this.agent?.close()?.catch(() => null);
        if (this.db) {
            void this.sessionRegistry
                .close(this.id, this.options.sessionPersistence === false, this.db.path)
                .catch(() => null);
        }
    }
    cleanup() {
        // release what the closed session holds; nothing reads these after close
        this.agent = null;
        this.commandRecorder = null;
        this.browserContext = undefined;
        this.plugins = null;
        this.commands = null;
        this.core = null;
    }
    onResource(event) {
        this.db.resources.insert(event.tabId, event.resource, event.postData, event.body, event.requestProcessingDetails, event.error);
        // don't broadcast intercepted resources
        if ((event.type === 'mitm-response' || event.type === 'browser-loaded') &&
            !event.requestProcessingDetails.wasIntercepted) {
            const tab = event.tabId ? this.tabsById.get(event.tabId) : undefined;
            tab?.emit('resource', event.resource);
        }
    }
    onWebsocketMessage(event) {
        this.db.websocketMessages.insert(event.lastCommandId, event.message);
    }
    onCookieChange(event) {
        this.db.storageChanges.insert(event.tabId, event.frameId, {
            type: 'cookie',
            action: event.action,
            securityOrigin: event.url.origin,
            key: event.cookie?.name,
            value: event.cookie?.value,
            meta: event.cookie,
            timestamp: event.timestamp,
        });
    }
    onResourceNeedsMerge(event) {
        this.db.resources.mergeWithExisting(event.resourceId, event.existingResource, event.newResourceDetails, event.requestProcessingDetails, event.error);
    }
    onBrowserLoadedResource(event) {
        this.db.resources.updateReceivedTime(event.resourceId, event.browserLoadedTime);
    }
    onBrowserRequestedResource(event) {
        this.db.resources.updateBrowserRequestId(event.resourceId, event);
    }
    onDevtoolsMessage(event) {
        this.db.devtoolsMessages.insert(event);
    }
    listenForNetworkEvents() {
        const requestSession = this.agent.mitmRequestSession;
        requestSession.bypassResourceRegistrationForHost = this.bypassResourceRegistrationForHost;
        this.events.on(requestSession, 'resource-state', this.onResourceStates.bind(this));
        this.events.on(requestSession, 'socket-close', this.onSocketClose.bind(this));
        this.events.on(requestSession, 'socket-connect', this.onSocketConnect.bind(this));
    }
    onResourceStates(event) {
        if (this.mode !== 'browserless' && !this.browserContext?.resources.isCollecting)
            return;
        this.db.resourceStates.insert(event.context.id, event.context.stateChanges);
    }
    onSocketClose(event) {
        this.recordSocket(event);
    }
    onSocketConnect(event) {
        this.recordSocket(event);
    }
    recordSocket(event) {
        if (this.mode !== 'browserless' && !this.browserContext?.resources.isCollecting)
            return;
        this.db.sockets.insert({
            id: event.socket.id,
            localAddress: event.socket.localAddress,
            remoteAddress: event.socket.remoteAddress,
            dnsResolvedIp: event.socket.dnsResolvedIp,
            alpn: event.socket.alpn,
            serverName: event.socket.serverName,
            createTime: event.socket.createTime,
            dnsLookupTime: event.socket.dnsLookupTime,
            ipcConnectionTime: event.socket.ipcConnectionTime,
            connectTime: event.socket.connectTime,
            bytesRead: event.socket.socket?.bytesRead,
            bytesWritten: event.socket.socket?.bytesWritten,
            errorTime: event.socket.errorTime,
            closeTime: event.socket.closeTime,
            connectError: event.socket.connectError,
        });
    }
    async onNewTab(parentTab, page, openParams) {
        const tab = Tab_1.default.create(this, page, parentTab?.id, openParams);
        this.recordTab(tab, parentTab.id);
        this.registerTab(tab);
        await tab.isReady;
        parentTab.emit('child-tab-created', tab);
        return tab;
    }
    registerTab(tab) {
        const id = tab.id;
        this.tabsById.set(id, tab);
        this.events.once(tab, 'close', () => {
            this.closedTabResults.push(...(tab.challenges?.results ?? []));
            this.tabsById.delete(id);
            if (this.tabsById.size === 0 && !this.isResettingState) {
                this.emit('all-tabs-closed');
            }
        });
        tab.page.popupInitializeFn = this.onNewTab.bind(this, tab);
        this.emit('tab-created', { tab });
        return tab;
    }
    recordLog(entry) {
        if (entry.sessionId === this.id || !entry.sessionId) {
            if (entry.action === 'Window.runCommand')
                entry.data = { id: entry.data.id };
            if (entry.action === 'Window.ranCommand')
                entry.data = null;
            this.db.sessionLogs.insert(entry);
        }
    }
    recordTab(tab, parentTabId) {
        this.db.tabs.insert(tab.id, tab.page.id, tab.page.devtoolsSession.id, this.viewport, parentTabId);
    }
    getConfiguration() {
        const { viewport, locale, timezoneId, geolocation, windowNavigatorPlatform } = this.emulationProfile;
        const userAgentOption = this.emulationProfile.userAgentOption;
        const browserEngine = this.browserEngine;
        // the emulator plugins choose both before the session is recorded
        if (!userAgentOption || !browserEngine) {
            throw new Error('This session has no user agent option or browser engine');
        }
        const { string: userAgentString, operatingSystemCleanName: operatingSystemName, operatingSystemVersion: osVersion, uaClientHintsPlatformVersion, browserVersion, browserName, } = userAgentOption;
        const browserFullVersion = [
            browserVersion.major,
            browserVersion.minor,
            browserVersion.build,
            browserVersion.patch,
        ]
            .filter(x => x !== undefined)
            .join('.');
        const operatingSystemVersion = [
            osVersion.major,
            osVersion.minor,
            osVersion.build,
            osVersion.patch,
        ]
            .filter(x => x !== undefined)
            .join('.');
        return {
            sessionId: this.id,
            ...this.options,
            // with the IPs the emulator looked up
            upstreamProxyIpMask: this.emulationProfile.upstreamProxyIpMask,
            viewport,
            locale,
            timezoneId,
            geolocation,
            userAgentString,
            operatingSystemName,
            uaClientHintsPlatformVersion,
            windowNavigatorPlatform,
            operatingSystemVersion,
            browserName,
            browserFullVersion,
            renderingEngine: browserEngine.name,
            renderingEngineVersion: browserEngine.fullVersion,
        };
    }
    recordSession(providedOptions) {
        if (!this.browserEngine) {
            let extraMessage = '.';
            if (this.options.userAgent)
                extraMessage = ` matching selector(${this.options.userAgent}).`;
            throw new Error(`Failed to select a browser engine${extraMessage}`);
        }
        const { sessionName: _name, scriptInvocationMeta, ...optionsToStore } = providedOptions;
        this.db.session.insert(this.getConfiguration(), this.createdTime, scriptInvocationMeta, this.emulationProfile.deviceProfile, 
        // a proxy password is not stored. A script that resumes the session from its record passes it again.
        (0, redactSecrets_1.redactSessionOptions)(optionsToStore), this.sessionTokenHash);
    }
    static async restoreOptionsFromSessionRecord(options, resumeSessionId, core) {
        // if session not active, re-create
        let db;
        try {
            const dbPath = Session.getDbPath(resumeSessionId, core, options.sessionDbDirectory);
            db = await acquireReader(core.sessionRegistry, resumeSessionId, dbPath);
        }
        catch {
            // not found
        }
        if (!db) {
            const data = [
                ''.padEnd(50, '-'),
                `------HERO SESSION ID`.padEnd(50, '-'),
                `------${core.dataDir}`.padEnd(50, '-'),
                `------${resumeSessionId ?? ''}`.padEnd(50, '-'),
                ''.padEnd(50, '-'),
            ].join('\n');
            throw new Error(`You're trying to resume a Hero session that could not be located.
${data}`);
        }
        let record;
        try {
            record = db.session.get();
        }
        finally {
            await core.sessionRegistry.release?.(db);
        }
        if (!record) {
            throw new Error(`The stored Hero session "${resumeSessionId}" has no session record.`);
        }
        // The record supplies defaults. Never reuse the source id for a new session.
        const supplied = definedOptions(options);
        Object.assign(options, record.createSessionOptions, {
            userAgent: record.userAgentString,
            locale: record.locale,
            timezoneId: record.timezoneId,
            viewport: record.viewport,
        }, supplied);
        if (supplied.sessionId === undefined)
            delete options.sessionId;
        options.userProfile ??= {};
        options.userProfile.deviceProfile ??= record.deviceProfile;
        return options;
    }
    /**
     * Creates or resumes a session. isTrustedClient: the client is the program that runs Core, so it may choose how
     * Chrome launches (see ConnectionToHeroClient.isTrusted). sessionToken: the token of a session this call creates. The
     * connection makes it first, so it knows it if the session fails.
     */
    static async create(options, core, isTrustedClient = false, sessionToken, signal) {
        signal?.throwIfAborted();
        let session;
        let tab = null;
        let isSessionResume = false;
        // tokens are checked by the connection before a session is created. Never store or log them.
        delete options.sessionToken;
        delete options.resumeSessionToken;
        delete options.replaySessionToken;
        // try to resume session. Modify options to match if not active.
        const { resumeSessionId, resumeSessionStartLocation } = options;
        if (resumeSessionId) {
            if (resumeSessionStartLocation !== 'sessionStart') {
                session = Session.get(resumeSessionId);
                if (session) {
                    if (session.isClosing)
                        throw new Error('Session is closing');
                    await session.resume(options, isTrustedClient);
                    if (session.isClosing)
                        throw new Error('Session is closing');
                    tab = session.getLastActiveTab();
                    isSessionResume = true;
                    session.logger.info('Continuing session', { options: (0, redactSecrets_1.redactSessionOptions)(options) });
                }
            }
            if (!session) {
                await Session.restoreOptionsFromSessionRecord(options, resumeSessionId, core);
            }
        }
        let createdSession;
        try {
            if (!session) {
                await core.start();
                signal?.throwIfAborted();
                session = new Session(options, core, isTrustedClient, sessionToken);
                createdSession = session;
                // A queued agent releases its admission waiter on close. Only a newly
                // allocated agent belongs to this creation attempt.
                const agent = session.agent;
                const cancel = () => {
                    void agent.close().catch(() => null);
                };
                signal?.addEventListener('abort', cancel, { once: true });
                try {
                    if (signal?.aborted)
                        cancel();
                    signal?.throwIfAborted();
                    await session.openBrowser();
                    signal?.throwIfAborted();
                }
                finally {
                    signal?.removeEventListener('abort', cancel);
                }
            }
            tab ??= await session.createTab();
        }
        catch (error) {
            // roll back a session this call created: release its id, pool slot, browser context, database and logs
            await createdSession?.close(true).catch(() => null);
            throw error;
        }
        if (resumeSessionId) {
            if (resumeSessionStartLocation === 'sessionStart' && session.id !== resumeSessionId) {
                const newId = session.id;
                const resumed = Session.get(resumeSessionId);
                // Bind the new session close to the original one if it's still open
                if (resumed) {
                    resumed.logger.info('Session resumed from start.', {
                        options: (0, redactSecrets_1.redactSessionOptions)(options),
                    });
                    resumed.events.once(resumed, 'closed', () => Session.get(newId)?.close(true));
                }
            }
            // Broadcast new event kept-alive to the original session
            if (!session.forwardedKeepAliveIds.has(resumeSessionId)) {
                session.forwardedKeepAliveIds.add(resumeSessionId);
                session.events.on(session, 'kept-alive', () => {
                    const resumed = Session.get(resumeSessionId);
                    if (resumed) {
                        resumed.awaitedEventEmitter.emit('rerun-kept-alive');
                    }
                });
            }
        }
        return { session, tab, isSessionResume };
    }
    /**
     * The path of a session's database: in a client-provided sessionDbDirectory (resolved as the constructor does), or
     * in Core's default directory.
     */
    static getDbPath(sessionId, core, sessionDbDirectory) {
        (0, SessionIds_1.assertValidSessionId)(sessionId);
        const directory = sessionDbDirectory
            ? core.resolveSessionDbDirectory(sessionDbDirectory)
            : core.sessionRegistry.defaultDir;
        return Path.resolve(directory, `${sessionId}.db`);
    }
    /**
     * Finds the session whose database is at dbPath, open or stored, and returns its sessionTokenHash and whether the
     * database has a session record. Returns null if there is no database at dbPath.
     */
    static async findSessionTokenHash(sessionId, dbPath, core) {
        const live = Session.get(sessionId);
        if (live?.db.path === dbPath) {
            return { sessionTokenHash: live.sessionTokenHash, isRecorded: true };
        }
        let db;
        try {
            db = await acquireReader(core.sessionRegistry, sessionId, dbPath);
        }
        catch {
            return null;
        }
        try {
            const record = db.session.get();
            return { sessionTokenHash: record?.sessionTokenHash, isRecorded: !!record };
        }
        finally {
            await core.sessionRegistry.release?.(db);
        }
    }
    static get(sessionId) {
        if (!sessionId)
            return undefined;
        return this.byId[sessionId];
    }
    static getTab(meta) {
        if (!meta)
            return undefined;
        const session = this.get(meta.sessionId);
        if (!session || meta.tabId === undefined)
            return undefined;
        return session.tabsById.get(meta.tabId);
    }
    static hasKeepAliveSessions() {
        for (const session of Object.values(this.byId)) {
            if (session.options.sessionKeepAlive)
                return true;
        }
        return false;
    }
    static sessionsWithBrowserId(browserId) {
        return Object.values(this.byId).filter(x => x.browserContext?.browserId === browserId);
    }
}
Session.events = new eventUtils_1.TypedEventEmitter();
Session.owned = new WeakMap();
Session.byId = Object.create(null);
exports.default = Session;
//# sourceMappingURL=Session.js.map