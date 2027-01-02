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
var _Pool_activeAgentsCount, _Pool_waitingForAvailability;
Object.defineProperty(exports, "__esModule", { value: true });
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const unblocked_agent_mitm_1 = require("@stag-org/unblocked-agent-mitm");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Queue_1 = __importDefault(require("@stag-org/commons/lib/Queue"));
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const Browser_1 = __importDefault(require("./Browser"));
const Agent_1 = __importDefault(require("./Agent"));
const env_1 = __importDefault(require("../env"));
const { log } = (0, Logger_1.default)(module);
class Pool extends eventUtils_1.TypedEventEmitter {
    get hasAvailability() {
        return this.activeAgentsCount < this.maxConcurrentAgents;
    }
    get activeAgentsCount() {
        return __classPrivateFieldGet(this, _Pool_activeAgentsCount, "f");
    }
    constructor(options = {}) {
        super();
        this.options = options;
        this.maxConcurrentAgents = 10;
        this.maxConcurrentAgentsPerBrowser = 10;
        this.browsersById = new Map();
        this.agentsById = new Map();
        this.plugins = [];
        this.pluginConfigs = {};
        _Pool_activeAgentsCount.set(this, 0);
        _Pool_waitingForAvailability.set(this, []);
        this.agentsByBrowserId = {};
        this.browserIdByAgentId = {};
        this.browserCreationQueue = new Queue_1.default(`BROWSER_CREATION_Q`, 1);
        this.events = new EventSubscriber_1.default();
        this.maxConcurrentAgents = options.maxConcurrentAgents ?? 10;
        this.maxConcurrentAgentsPerBrowser = options.maxConcurrentAgentsPerBrowser ?? 10;
        this.plugins = options.plugins ?? [];
        this.pluginConfigs = options.pluginConfigs ?? {};
        this.logger = options.logger?.createChild(module) ?? log.createChild(module, {});
    }
    async start() {
        const closing = this.isClosing;
        if (closing) {
            await closing;
            if (this.isClosing === closing) {
                this.browserCreationQueue.reset();
                this.isClosing = undefined;
            }
        }
        this.logger.info('Pool.start');
        await this.startSharedMitm();
    }
    createAgent(options) {
        options ??= {};
        if (this.options.defaultBrowserEngine) {
            options.browserEngine ??= Browser_1.default.copyEngine(this.options.defaultBrowserEngine);
        }
        options.plugins ??= [...this.plugins];
        options.pluginConfigs ??= structuredClone(this.pluginConfigs);
        const agent = new Agent_1.default(options, this);
        this.agentsById.set(agent.id, agent);
        // also for an agent that never held a slot (browserless, or closed while it waited)
        this.events.once(agent, 'close', () => this.agentsById.delete(agent.id));
        this.emit('agent-created', { agent });
        return agent;
    }
    async waitForAvailability(agent) {
        this.logger.info('Pool.waitForAvailability', {
            maxConcurrentAgents: this.maxConcurrentAgents,
            activeAgentsCount: this.activeAgentsCount,
            waitingForAvailability: __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").length,
        });
        if (this.hasAvailability) {
            this.registerActiveAgent(agent);
            return;
        }
        const resolvablePromise = new Resolvable_1.default();
        const waiting = { agent, promise: resolvablePromise };
        __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").push(waiting);
        // an agent that closes while it waits gives up its place: admitted later, it would never release the slot
        const closeListener = this.events.once(agent, 'close', () => {
            const index = __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").indexOf(waiting);
            if (index >= 0)
                __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").splice(index, 1);
            resolvablePromise.reject(new IPendingWaitEvent_1.CanceledPromiseError('The agent closed while it waited for availability'), true);
        });
        try {
            await resolvablePromise.promise;
        }
        finally {
            this.events.off(closeListener);
        }
    }
    async createMitmProxy() {
        this.certificateGenerator ??= unblocked_agent_mitm_1.MitmProxy.createCertificateGenerator(this.options.certificateStore, this.options.dataDir);
        return await unblocked_agent_mitm_1.MitmProxy.start(this.certificateGenerator);
    }
    async getBrowser(engine, agentId, hooks, launchArgs) {
        // Capture the actual owner before queueing. Manual callers may supply an id
        // without registering an Agent, and ids can be reused after a close.
        const owner = this.agentsById.get(agentId);
        const checkOwner = () => {
            if (owner && this.agentsById.get(agentId) !== owner)
                throw new IPendingWaitEvent_1.CanceledPromiseError('Agent closed while waiting for a browser');
        };
        return await this.browserCreationQueue.run(async () => {
            checkOwner();
            if (this.isClosing)
                throw new IPendingWaitEvent_1.CanceledPromiseError('Browser pool shutting down');
            launchArgs ??= {};
            const directProxy = (env_1.default.disableMitm || launchArgs.disableMitm) && launchArgs.disableIncognito
                ? hooks.profile?.upstreamProxyUrl
                : undefined;
            // A default context has no createBrowserContext call to apply its route.
            // Keep credentials out of process arguments and leave the shared engine untouched.
            if (directProxy) {
                const url = new URL(directProxy);
                if (!['http:', 'https:', 'socks4:', 'socks5:'].includes(url.protocol) || !url.hostname)
                    throw new Error('Unsupported default context proxy');
                engine = Browser_1.default.copyEngine(engine);
                engine.launchArguments = engine.launchArguments.filter(arg => !arg.startsWith('--proxy-server='));
                engine.launchArguments.push(`--proxy-server=${url.protocol}//${url.host}`);
            }
            const needsBrowserLevelProxy = !directProxy && (launchArgs.disableMitm !== true || !!hooks.profile?.upstreamProxyUrl);
            if (!this.sharedMitmProxy && needsBrowserLevelProxy)
                await this.start();
            if (this.isClosing)
                throw new IPendingWaitEvent_1.CanceledPromiseError('Browser pool shutting down');
            if (needsBrowserLevelProxy) {
                launchArgs.proxyPort ??= this.sharedMitmProxy?.port;
            }
            checkOwner();
            const browser = new Browser_1.default(engine, hooks, launchArgs);
            await browser.configuration;
            if (this.isClosing)
                throw new IPendingWaitEvent_1.CanceledPromiseError('Browser pool shutting down');
            for (const existingBrowser of this.browsersById.values()) {
                const agents = this.agentsByBrowserId[existingBrowser.id] ?? 0;
                if (existingBrowser.canReuse &&
                    agents < this.maxConcurrentAgentsPerBrowser &&
                    // a browser another CDP client may drive belongs to one session (#55)
                    !existingBrowser.allowExternalDriver &&
                    // The singleton default context must have one owner for its entire lifetime.
                    !existingBrowser.usesDefaultContext &&
                    !browser.usesDefaultContext &&
                    !browser.allowExternalDriver &&
                    // compare with the new browser's flags, which plugins have filled in (onNewBrowser)
                    existingBrowser.isEqualEngine(browser.engine) &&
                    // a headed browser on the real display and one on Hero's virtual display have the same flags
                    !!existingBrowser.engine.isVirtualDisplay === !!browser.engine.isVirtualDisplay &&
                    // extensions run in every context of a browser
                    existingBrowser.extensionsKey === browser.extensionsKey) {
                    this.agentsByBrowserId[existingBrowser.id] ??= 0;
                    this.agentsByBrowserId[existingBrowser.id] += 1;
                    this.browserIdByAgentId[agentId] = existingBrowser.id;
                    return existingBrowser;
                }
            }
            this.agentsByBrowserId[browser.id] ??= 0;
            this.agentsByBrowserId[browser.id] += 1;
            this.browserIdByAgentId[agentId] = browser.id;
            // ensure enough listeners is possible
            browser.setMaxListeners(this.maxConcurrentAgents * 5);
            this.browsersById.set(browser.id, browser);
            const contextEvent = this.events.on(browser, 'new-context', this.watchForContextPagesClosed.bind(this));
            const sessionEvent = this.events.on(browser, 'new-session', this.onSession.bind(this));
            const closeEvent = this.events.once(browser, 'close', () => this.onBrowserClosed(browser.id, contextEvent, sessionEvent));
            try {
                await browser.launch();
                checkOwner();
                if (this.isClosing)
                    throw new IPendingWaitEvent_1.CanceledPromiseError('Browser pool shutting down');
            }
            catch (error) {
                this.browsersById.delete(browser.id);
                delete this.agentsByBrowserId[browser.id];
                delete this.browserIdByAgentId[agentId];
                await browser.close().catch(() => null);
                this.events.off(contextEvent, sessionEvent, closeEvent);
                throw error;
            }
            this.emit('browser-launched', { browser });
            return browser;
        });
    }
    async close() {
        if (this.isClosing)
            return this.isClosing.promise;
        this.isClosing = new Resolvable_1.default();
        try {
            const logId = log.stats('Pool.Closing', {
                sessionId: null,
                browsers: this.browsersById.size,
            });
            for (const { promise } of __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f")) {
                promise.reject(new IPendingWaitEvent_1.CanceledPromiseError('Agent pool shutting down'), true);
            }
            __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").length = 0;
            this.browserCreationQueue.stop(new IPendingWaitEvent_1.CanceledPromiseError('Browser pool shutting down'));
            const closePromises = [];
            for (const agent of this.agentsById.values()) {
                closePromises.push(agent.close().catch(err => err));
            }
            for (const browser of this.browsersById.values()) {
                closePromises.push(browser.close().catch(err => err));
            }
            this.browsersById.clear();
            if (this.mitmStartPromise) {
                if (!this.sharedMitmProxy)
                    closePromises.push(this.mitmStartPromise.then(x => x.close()).catch(err => err));
                this.mitmStartPromise = undefined;
            }
            if (this.sharedMitmProxy) {
                this.sharedMitmProxy.close();
                this.sharedMitmProxy = undefined;
            }
            if (this.certificateGenerator) {
                this.certificateGenerator.close();
                this.certificateGenerator = undefined;
            }
            try {
                const errors = await Promise.all(closePromises);
                this.events.close();
                log.stats('Pool.Closed', {
                    parentLogId: logId,
                    sessionId: null,
                    errors: errors.filter(Boolean),
                });
            }
            catch (error) {
                log.error('Error in Pool.Close', { parentLogId: logId, sessionId: null, error });
            }
        }
        finally {
            this.isClosing.resolve();
        }
    }
    registerActiveAgent(agent) {
        __classPrivateFieldSet(this, _Pool_activeAgentsCount, __classPrivateFieldGet(this, _Pool_activeAgentsCount, "f") + 1, "f");
        try {
            this.events.once(agent, 'close', this.onAgentClosed.bind(this, agent.id));
        }
        catch (err) {
            __classPrivateFieldSet(this, _Pool_activeAgentsCount, __classPrivateFieldGet(this, _Pool_activeAgentsCount, "f") - 1, "f");
            throw err;
        }
    }
    onSession(args) {
        args?.session?.setMaxListeners(this.maxConcurrentAgentsPerBrowser + 1);
    }
    onAgentClosed(closedAgentId) {
        __classPrivateFieldSet(this, _Pool_activeAgentsCount, __classPrivateFieldGet(this, _Pool_activeAgentsCount, "f") - 1, "f");
        const browserId = this.browserIdByAgentId[closedAgentId];
        if (this.agentsByBrowserId[browserId]) {
            this.agentsByBrowserId[browserId] -= 1;
            if (this.agentsByBrowserId[browserId] === 0) {
                delete this.agentsByBrowserId[browserId];
                const browser = this.browsersById.get(browserId);
                // These browsers are excluded from reuse, even when idle.
                if (!this.isClosing &&
                    browser &&
                    (browser.usesDefaultContext || browser.allowExternalDriver)) {
                    void browser
                        .close()
                        .catch(error => this.logger.warn('Pool.CloseDedicatedBrowserError', { error }));
                }
            }
            delete this.browserIdByAgentId[closedAgentId];
        }
        this.logger.info('Pool.ReleasingAgent', {
            maxConcurrentAgents: this.maxConcurrentAgents,
            activeAgentsCount: this.activeAgentsCount,
            waitingForAvailability: __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").length,
        });
        if (!__classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").length || !this.hasAvailability) {
            return;
        }
        while (__classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").length && this.hasAvailability) {
            const next = __classPrivateFieldGet(this, _Pool_waitingForAvailability, "f").shift();
            if (!next)
                break;
            const { agent, promise } = next;
            this.registerActiveAgent(agent);
            promise.resolve();
        }
    }
    async startSharedMitm() {
        if (this.sharedMitmProxy || env_1.default.disableMitm === true)
            return;
        if (this.mitmStartPromise) {
            await this.mitmStartPromise;
        }
        else {
            this.mitmStartPromise = this.createMitmProxy();
            this.certificateGenerator ??= unblocked_agent_mitm_1.MitmProxy.createCertificateGenerator(this.options.certificateStore, this.options.dataDir);
            const pending = this.mitmStartPromise;
            try {
                const proxy = await pending;
                if (this.isClosing || pending !== this.mitmStartPromise)
                    throw new IPendingWaitEvent_1.CanceledPromiseError('Browser pool shutting down');
                this.sharedMitmProxy = proxy;
            }
            catch (error) {
                if (this.mitmStartPromise === pending)
                    this.mitmStartPromise = undefined;
                throw error;
            }
        }
    }
    async onBrowserClosed(browserId, ...listeners) {
        if (this.isClosing)
            return;
        for (const agent of this.agentsById.values()) {
            if (agent.browserContext?.browserId === browserId)
                await agent.close();
        }
        this.events.off(...listeners);
        this.logger.info('Browser.closed', {
            engine: this.browsersById.get(browserId)?.engine,
            browserId,
        });
        this.browsersById.delete(browserId);
        if (this.browsersById.size === 0) {
            this.emit('all-browsers-closed');
        }
    }
    watchForContextPagesClosed(event) {
        const browserContext = event.context;
        const registeredEvent = this.events.on(browserContext, 'all-pages-closed', this.checkForInactiveBrowserEngine.bind(this, browserContext.browser.id));
        this.events.once(browserContext, 'close', () => this.events.off(registeredEvent));
    }
    checkForInactiveBrowserEngine(browserId) {
        let hasWindows = false;
        for (const agent of this.agentsById.values()) {
            if (agent.browserContext?.browserId === browserId) {
                hasWindows = agent.browserContext.pagesById.size > 0;
                if (hasWindows)
                    break;
            }
        }
        this.logger.info('Browser.allPagesClosed', {
            browserId,
            engineHasOtherOpenPages: hasWindows,
        });
        if (hasWindows)
            return;
        const browser = this.browsersById.get(browserId);
        if (browser) {
            this.emit('browser-has-no-open-windows', { browser });
        }
    }
}
_Pool_activeAgentsCount = new WeakMap(), _Pool_waitingForAvailability = new WeakMap();
exports.default = Pool;
//# sourceMappingURL=Pool.js.map