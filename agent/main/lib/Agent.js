"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
require("@stag-org/commons/lib/SourceMapSupport");
const unblocked_agent_mitm_1 = require("@stag-org/unblocked-agent-mitm");
const nanoid_1 = require("nanoid");
const env_1 = __importDefault(require("../env"));
const Plugins_1 = __importDefault(require("./Plugins"));
const Pool_1 = __importDefault(require("./Pool"));
const { log } = (0, Logger_1.default)(module);
class Agent extends eventUtils_1.TypedEventEmitter {
    get emulationProfile() {
        return this.plugins.profile;
    }
    /**
     * The agent's network stack. Its DNS, TCP and TLS settings come from hooks that run when it is created, so it is
     * created on first use (at the latest when the agent opens), after plugins such as Hero's Core plugins are hooked.
     */
    get mitmRequestSession() {
        if (!this.requestSession) {
            const profile = this.plugins.profile;
            this.requestSession = new unblocked_agent_mitm_1.RequestSession(this.id, this.plugins, this.logger, profile.upstreamProxyUrl, profile.upstreamProxyUseLocalDns, profile.allowInsecureCertificates);
            // nothing else would stop its process
            if (this.isClosing)
                this.requestSession.close();
        }
        return this.requestSession;
    }
    get isIncognito() {
        return this.plugins.profile.options?.disableIncognito !== true;
    }
    get proxyConnectionInfo() {
        if (!this.enableMitm) {
            if (!this.emulationProfile.upstreamProxyUrl)
                return null;
            const url = new URL(this.emulationProfile.upstreamProxyUrl);
            return {
                address: `${url.protocol}//${url.host}`,
                username: decodeURIComponent(url.username),
                password: decodeURIComponent(url.password),
            };
        }
        if (this.isolatedMitm) {
            // don't use password for an isolated mitm proxy
            return { address: `127.0.0.1:${this.isolatedMitm.port}` };
        }
        return { address: null, password: this.mitmRequestSession.proxyPassword };
    }
    constructor(options = {}, pool) {
        super();
        this.options = options;
        this.browserContext = null;
        this.events = new EventSubscriber_1.default();
        this.enableMitm = true;
        this.closeBrowserOnClose = false;
        // We use secretKey all through Agent components to make sure websites can't test if hero is present.
        // Without this secretKey if would be pretty easy to detect hero.
        this.secretKey = (0, nanoid_1.nanoid)();
        this.id = options.id ?? (0, nanoid_1.nanoid)();
        if (pool) {
            this.pool = pool;
        }
        else {
            this.pool = new Pool_1.default({ maxConcurrentAgents: 1 });
            this.closeBrowserOnClose = true;
        }
        this.logger =
            options.logger?.createChild(module) ??
                log.createChild(module, {
                    sessionId: this.id,
                });
        this.plugins = new Plugins_1.default(options, options.plugins, options.pluginConfigs);
        this.enableMitm = !env_1.default.disableMitm && !this.plugins.profile.options?.disableMitm;
        this.logger.info('Agent created', {
            id: this.id,
            incognito: this.isIncognito,
            hasHooks: !!this.plugins.hasHooks,
            browserEngine: this.plugins.profile.browserEngine
                ? { fullVersion: this.plugins.profile.browserEngine.fullVersion }
                : 'unassigned',
        });
    }
    async finishConfiguration() {
        await this.plugins.waitForConfigured();
        if (this.isClosing)
            throw new Error('Agent closed');
        // Hooks registered after construction can set the required network route.
        // Apply both fields before the first request, including HTTP-only startup.
        const profile = this.plugins.profile;
        this.mitmRequestSession.upstreamProxyUrl = profile.upstreamProxyUrl;
        this.mitmRequestSession.upstreamProxyUseSystemDns = profile.upstreamProxyUseLocalDns;
    }
    async open() {
        if (this.isClosing)
            throw new Error('Agent closed');
        if (this.isOpen)
            return this.isOpen.promise;
        const isOpen = new Resolvable_1.default();
        this.isOpen = isOpen;
        try {
            const pool = this.pool;
            await this.waitForPoolSlot();
            await this.finishConfiguration();
            if (!this.options.browserEngine)
                throw new Error('A browserEngine is required to create a new Agent instance.');
            const browser = await pool.getBrowser(this.options.browserEngine, this.id, this.plugins, this.plugins.profile.options);
            if (this.isClosing) {
                if (this.closeBrowserOnClose)
                    await browser.close();
                throw new Error('Agent closed');
            }
            this.events.once(browser, 'close', () => this.close());
            if (this.enableMitm) {
                if (browser.supportsBrowserContextProxy && this.isIncognito) {
                    const mitmProxy = await pool.createMitmProxy();
                    if (this.isClosing) {
                        mitmProxy.close();
                        throw new Error('Agent closed');
                    }
                    this.isolatedMitm = mitmProxy;
                    // register session will automatically close with the request session
                    mitmProxy.registerSession(this.mitmRequestSession, true);
                }
                else {
                    if (!pool.sharedMitmProxy)
                        throw new Error('The pool has no shared MITM proxy (call pool.start() first).');
                    pool.sharedMitmProxy.registerSession(this.mitmRequestSession, false);
                }
            }
            this.logger.info('Agent Opening in Pool', {
                id: this.id,
                browserId: browser.id,
                mitmEnabled: this.enableMitm,
                usingIsolatedMitm: !!this.isolatedMitm,
                isIncognito: this.isIncognito,
            });
            const context = await this.createBrowserContext(browser);
            isOpen.resolve(context);
            return context;
        }
        catch (err) {
            await this.close();
            isOpen.reject(err);
            return isOpen.promise;
        }
    }
    /**
     * Prepare the agent's network stack for requests sent without a browser (a browserless session): the plugins'
     * onHttpAgentInitialized hooks run as they do when a browser context opens.
     */
    async openHttpOnly() {
        if (this.isClosing)
            throw new Error('Agent closed');
        if (this.isHttpOnlyOpen)
            return this.isHttpOnlyOpen;
        // counts against the pool's limit like a browser, without a slot in a browser
        this.isHttpOnlyOpen = (async () => {
            await this.waitForPoolSlot();
            await this.finishConfiguration();
            await this.plugins.onHttpAgentInitialized(this.mitmRequestSession.requestAgent);
            if (this.isClosing)
                throw new Error('Agent closed');
        })().catch(async (error) => {
            // Like open(), release the shared pool reservation on failed startup.
            await this.close();
            throw error;
        });
        return this.isHttpOnlyOpen;
    }
    async newPage() {
        const browserContext = this.browserContext ?? (await this.open());
        return browserContext.newPage();
    }
    hook(hooks) {
        this.plugins.hook(hooks);
        return this;
    }
    async close() {
        if (this.isClosing)
            return this.isClosing;
        const id = this.logger.info('Agent.Closing');
        const isClosing = new Resolvable_1.default();
        this.isClosing = isClosing;
        try {
            await this.browserContext?.close();
        }
        catch (error) {
            this.logger.warn('Agent.CloseBrowserContextError', { error });
        }
        try {
            this.requestSession?.close();
        }
        catch (error) {
            this.logger.warn('Agent.CloseMitmRequestSessionError', { error });
        }
        try {
            this.isolatedMitm?.close();
        }
        catch (error) {
            this.logger.warn('Agent.CloseIsolatedError', { error });
        }
        // A standalone agent owns the pool, which in turn owns every browser it launched.
        // Event listeners are not awaited, so join pool shutdown before settling close.
        if (this.closeBrowserOnClose) {
            try {
                await this.pool.close();
            }
            catch (error) {
                this.logger.warn('Agent.ClosePoolError', { error });
            }
        }
        try {
            this.emit('close');
            this.events.close();
            this.plugins.onClose();
            this.cleanup();
        }
        catch (error) {
            this.logger.warn('Agent.CloseError', { parentLogId: id, error });
        }
        finally {
            this.logger.stats('Agent.Closed', { parentLogId: id });
            isClosing.resolve();
        }
        return isClosing.promise;
    }
    async createBrowserContext(browser) {
        const browserContext = await browser.newContext({
            logger: this.logger,
            proxy: this.proxyConnectionInfo,
            hooks: this.plugins,
            isIncognito: this.isIncognito,
            commandMarker: this.options.commandMarker,
            secretKey: this.secretKey,
        });
        if (this.isClosing) {
            await browserContext.close();
            throw new Error('Agent closed');
        }
        this.browserContext = browserContext;
        this.events.once(browserContext, 'close', () => this.close());
        if (this.enableMitm) {
            // hook request session to browserContext (this is how RequestSession subscribes to new page creations)
            this.plugins.hook(this.mitmRequestSession);
            const requestSession = this.mitmRequestSession;
            browserContext.resources.connectToMitm(requestSession);
            await this.plugins.onHttpAgentInitialized(requestSession.requestAgent);
        }
        else {
            await this.plugins.onHttpAgentInitialized(null);
        }
        return browserContext;
    }
    // one slot per agent, whether it opens a browser or only its network stack
    waitForPoolSlot() {
        this.poolSlot ??= this.pool.waitForAvailability(this);
        return this.poolSlot;
    }
    cleanup() {
        this.browserContext = null;
        this.isOpen = undefined;
        this.isolatedMitm = undefined;
        this.options.commandMarker = undefined;
    }
}
exports.default = Agent;
//# sourceMappingURL=Agent.js.map