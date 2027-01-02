"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const utils_1 = require("@stag-org/commons/lib/utils");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const nanoid_1 = require("nanoid");
const url_1 = require("url");
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const Page_1 = __importDefault(require("./Page"));
const Resources_1 = __importDefault(require("./Resources"));
const WebsocketMessages_1 = __importDefault(require("./WebsocketMessages"));
const DefaultCommandMarker_1 = require("./DefaultCommandMarker");
const DevtoolsSessionLogger_1 = __importDefault(require("./DevtoolsSessionLogger"));
const { log } = (0, Logger_1.default)(module);
class BrowserContext extends eventUtils_1.TypedEventEmitter {
    get browserId() {
        return this.browser.id;
    }
    constructor(browser, isIncognito, options) {
        super();
        this.workersById = new Map();
        this.pagesById = new Map();
        this.pagesByTabId = new Map();
        this.targetsById = new Map();
        this.devtoolsSessionsById = new Map();
        this.hooks = {};
        this.isIncognito = true;
        this.idTracker = {
            navigationId: 0,
            tabId: 0,
            frameId: 0,
        };
        this.attachedTargetIds = new Set();
        this.pageHooks = new Map();
        this.pageOptionsByTargetId = new Map();
        this.createdTargetIds = new Set();
        this.creatingTargetPromises = [];
        this.waitForPageAttachedById = new Map();
        this.events = new EventSubscriber_1.default();
        this.browser = browser;
        this.proxy = options?.proxy;
        this.isIncognito = isIncognito;
        this.logger = options?.logger ?? log;
        this.hooks = options?.hooks ?? {};
        // main-world callbacks are matched on it, so every context needs one
        this.secretKey = options?.secretKey ?? (0, nanoid_1.nanoid)();
        this.commandMarker = options?.commandMarker ?? new DefaultCommandMarker_1.DefaultCommandMarker(this);
        this.resources = new Resources_1.default(this);
        this.websocketMessages = new WebsocketMessages_1.default(this.logger);
        const devtoolsSessionLogger = new DevtoolsSessionLogger_1.default(this);
        this.devtoolsSessionLogger = devtoolsSessionLogger;
        devtoolsSessionLogger.subscribeToDevtoolsMessages(this.browser.devtoolsSession, {
            sessionType: 'browser',
        });
    }
    async open() {
        if (!this.isIncognito)
            return;
        const createContextOptions = {
            disposeOnDetach: true,
        };
        if (this.proxy?.address) {
            createContextOptions.proxyBypassList = '<-loopback>';
            createContextOptions.proxyServer = this.proxy.address;
        }
        // Creates a new incognito browser context. This won't share cookies/cache with other browser contexts.
        const { browserContextId } = await this.browser.devtoolsSession.send('Target.createBrowserContext', createContextOptions, this);
        this.id = browserContextId;
        this.logger = this.logger.createChild(module, {
            browserContextId,
        });
    }
    async newPage(options) {
        if (this.isClosing)
            throw new IPendingWaitEvent_1.CanceledPromiseError('BrowserContext shutting down');
        const createTargetPromise = new Resolvable_1.default();
        this.creatingTargetPromises.push(createTargetPromise.promise);
        let targetId;
        try {
            ({ targetId } = await this.sendWithBrowserDevtoolsSession('Target.createTarget', {
                url: 'about:blank',
                browserContextId: this.id,
                background: options ? true : undefined,
                // On Hero's virtual display, each page gets its own window: a page in a background tab is
                // hidden (no painting, throttled), where headless Chrome treats every page as visible.
                newWindow: this.browser.engine.isVirtualDisplay ? true : undefined,
            }));
            this.createdTargetIds.add(targetId);
            if (!this.id && !this.reportedId) {
                const { targetInfo } = await this.sendWithBrowserDevtoolsSession('Target.getTargetInfo', {
                    targetId,
                });
                this.reportedId = targetInfo.browserContextId;
                this.targetsById.set(targetId, targetInfo);
            }
            this.pageOptionsByTargetId.set(targetId, options);
            await this.attachToTarget(targetId);
        }
        finally {
            // settle it when creation fails too: every page that attaches waits for the pending creations
            createTargetPromise.resolve();
            const idx = this.creatingTargetPromises.indexOf(createTargetPromise.promise);
            if (idx >= 0)
                void this.creatingTargetPromises.splice(idx, 1);
        }
        // close may have already canceled all waiters while attachToTarget was in flight.
        if (this.isClosing)
            throw new IPendingWaitEvent_1.CanceledPromiseError('BrowserContext shutting down');
        let page = this.pagesById.get(targetId);
        if (!page) {
            const pageAttachedPromise = new Resolvable_1.default(60e3, 'Error creating page. Timed-out waiting to attach');
            this.waitForPageAttachedById.set(targetId, pageAttachedPromise);
            try {
                page = await pageAttachedPromise.promise;
            }
            finally {
                this.waitForPageAttachedById.delete(targetId);
            }
        }
        await page.isReady;
        if (page.isClosed)
            throw new Error('Page has been closed.');
        return page;
    }
    addPageInitializationOptions(optionsByTargetId, hooks) {
        for (const [targetId, options] of Object.entries(optionsByTargetId)) {
            if (hooks)
                this.pageHooks.set(targetId, hooks);
            this.pageOptionsByTargetId.set(targetId, options);
        }
    }
    trackPage(page) {
        this.pagesById.set(page.id, page);
        this.pagesByTabId.set(page.tabId, page);
    }
    initializePage(page) {
        if (page.runPageScripts === false)
            return Promise.resolve();
        return (this.pageHooks.get(page.targetId) ?? this.hooks).onNewPage?.(page) ?? Promise.resolve();
    }
    initializeOutOfProcessIframe(frame) {
        if (frame.page.runPageScripts === false)
            return Promise.resolve();
        return ((this.pageHooks.get(frame.page.targetId) ?? this.hooks).onNewFrameProcess?.(frame.frame) ??
            Promise.resolve());
    }
    onIframeAttached(devtoolsSession, targetInfo, pageId) {
        const page = this.pagesById.get(pageId);
        if (!page)
            return;
        this.devtoolsSessionLogger?.subscribeToDevtoolsMessages(devtoolsSession, {
            sessionType: 'iframe',
            pageTargetId: pageId,
            iframeTargetId: targetInfo.targetId,
        });
    }
    async onPageAttached(devtoolsSession, targetInfo) {
        this.attachedTargetIds.add(targetInfo.targetId);
        this.targetsById.set(targetInfo.targetId, targetInfo);
        await Promise.all(this.creatingTargetPromises);
        if (this.isClosing ||
            !this.attachedTargetIds.has(targetInfo.targetId) ||
            !devtoolsSession.isConnected()) {
            const error = new IPendingWaitEvent_1.CanceledPromiseError('Page closed before attachment');
            this.waitForPageAttachedById.get(targetInfo.targetId)?.reject(error, true);
            throw error;
        }
        const existingPage = this.pagesById.get(targetInfo.targetId);
        if (existingPage)
            return existingPage;
        this.devtoolsSessionLogger?.subscribeToDevtoolsMessages(devtoolsSession, {
            sessionType: 'page',
            pageTargetId: targetInfo.targetId,
        });
        const pageOptions = this.pageOptionsByTargetId.get(targetInfo.targetId);
        let opener = targetInfo.openerId ? this.pagesById.get(targetInfo.openerId) || null : null;
        if (pageOptions?.triggerPopupOnPageId) {
            opener = this.pagesById.get(pageOptions.triggerPopupOnPageId) ?? null;
        }
        // make the first page the active page
        if (!opener && !this.createdTargetIds.has(targetInfo.targetId)) {
            opener = this.pagesById.values().next().value ?? null;
        }
        const page = new Page_1.default(devtoolsSession, targetInfo.targetId, this, this.logger, opener, pageOptions);
        this.lastOpenedPage = page;
        this.waitForPageAttachedById.get(page.targetId)?.resolve(page);
        try {
            await page.isReady;
        }
        catch (error) {
            // An unsuccessful initialization must not leave a tab in the page indexes.
            // Only close remote targets created by this context.
            if (this.pagesById.get(page.targetId) === page) {
                const owned = this.createdTargetIds.delete(page.targetId);
                this.pageOptionsByTargetId.delete(page.targetId);
                if (this.lastOpenedPage === page)
                    this.lastOpenedPage = opener ?? undefined;
                this.onTargetDetached(page.targetId);
                if (owned) {
                    await this.sendWithBrowserDevtoolsSession('Target.closeTarget', {
                        targetId: page.targetId,
                    }).catch(() => null);
                }
            }
            throw error;
        }
        this.emit('page', { page });
        return page;
    }
    onTargetDetached(targetId) {
        this.attachedTargetIds.delete(targetId);
        this.targetsById.delete(targetId);
        this.createdTargetIds.delete(targetId);
        this.pageOptionsByTargetId.delete(targetId);
        this.pageHooks.delete(targetId);
        this.onPageTargetGone(targetId);
        const devtoolsSession = this.devtoolsSessionsById.get(targetId);
        if (devtoolsSession) {
            this.devtoolsSessionsById.delete(targetId);
            this.onDevtoolsPanelDetached(devtoolsSession);
        }
    }
    onDevtoolsPanelAttached(devtoolsSession, targetInfo) {
        this.targetsById.set(targetInfo.targetId, targetInfo);
        this.devtoolsSessionsById.set(targetInfo.targetId, devtoolsSession);
        this.hooks.onDevtoolsPanelAttached?.(devtoolsSession, targetInfo).catch(() => null);
    }
    onDevtoolsPanelDetached(devtoolsSession) {
        this.hooks.onDevtoolsPanelDetached?.(devtoolsSession).catch(() => null);
    }
    async onSharedWorkerAttached(devtoolsSession, targetInfo, waitingForDebugger) {
        const page = [...this.pagesById.values()].find(x => !x.isClosed) ?? this.pagesById.values().next().value;
        if (!page)
            throw new Error(`No page to attach shared worker ${targetInfo.targetId} to`);
        await page.onWorkerAttached(devtoolsSession, targetInfo, waitingForDebugger);
    }
    beforeWorkerAttached(devtoolsSession, workerTargetId, pageTargetId) {
        this.devtoolsSessionLogger?.subscribeToDevtoolsMessages(devtoolsSession, {
            sessionType: 'worker',
            pageTargetId,
            workerTargetId,
        });
    }
    onWorkerAttached(worker) {
        this.workersById.set(worker.id, worker);
        this.events.once(worker, 'close', () => {
            if (this.workersById.get(worker.id) === worker)
                this.workersById.delete(worker.id);
        });
        this.emit('worker', { worker });
    }
    targetDestroyed(targetId) {
        // Chrome may deliver destruction and detachment in either order or omit one.
        this.onTargetDetached(targetId);
    }
    targetKilled(targetId, errorCode) {
        const page = this.pagesById.get(targetId);
        if (!page)
            return;
        try {
            page.onTargetKilled(errorCode);
        }
        finally {
            this.onTargetDetached(targetId);
        }
    }
    async attachToTarget(targetId) {
        // chrome 80 still needs you to manually attach
        if (!this.attachedTargetIds.has(targetId)) {
            await this.sendWithBrowserDevtoolsSession('Target.attachToTarget', {
                targetId,
                flatten: true,
            });
        }
    }
    async close() {
        if (this.isClosing)
            return this.isClosing;
        const resolvable = new Resolvable_1.default();
        this.isClosing = resolvable.promise;
        const logId = this.logger.info('BrowserContext.Closing');
        try {
            try {
                for (const waitingPage of this.waitForPageAttachedById.values()) {
                    waitingPage.reject(new IPendingWaitEvent_1.CanceledPromiseError('BrowserContext shutting down'), true);
                }
                if (this.browser.devtoolsSession.isConnected()) {
                    await Promise.all([...this.pagesById.values()].map(x => x.close()));
                    // can only close with id
                    if (this.id) {
                        // give it a second, but don't hang here
                        await Promise.race([
                            this.sendWithBrowserDevtoolsSession('Target.disposeBrowserContext', {
                                browserContextId: this.id,
                            }).catch(err => {
                                if (err instanceof IPendingWaitEvent_1.CanceledPromiseError)
                                    return;
                                throw err;
                            }),
                            new Promise(resolve => setTimeout(resolve, 2e3)),
                        ]);
                    }
                }
            }
            finally {
                [...this.pagesById.values()].map(x => x.didClose());
                this.websocketMessages.cleanup();
                this.resources.cleanup();
                this.events.close();
                this.emit('close');
                this.devtoolsSessionLogger?.close();
                this.removeAllListeners();
                this.cleanup();
                this.logger.stats('BrowserContext.Closed', { parentLogId: logId });
            }
        }
        finally {
            resolvable.resolve();
        }
        return this.isClosing;
    }
    async getCookies(url) {
        const { cookies } = await this.sendWithBrowserDevtoolsSession('Storage.getCookies', {
            browserContextId: this.id,
        });
        return cookies
            .map(c => {
            return {
                name: c.name,
                value: c.value,
                secure: c.secure,
                sameSite: c.sameSite,
                partitionKey: c.partitionKey,
                partitionKeyOpaque: c.partitionKeyOpaque,
                sameParty: c.sameParty,
                expires: c.expires === -1 ? undefined : new Date(c.expires * 1000).toISOString(),
                httpOnly: c.httpOnly,
                path: c.path,
                domain: c.domain,
            };
        })
            .filter(c => {
            if (!url)
                return true;
            const domain = c.domain ?? '';
            if (!matchesCookieHost(url.hostname, domain))
                return false;
            const path = c.path || '/';
            if (url.pathname !== path &&
                !url.pathname.startsWith(path.endsWith('/') ? path : path + '/'))
                return false;
            if (c.secure &&
                url.protocol !== 'https:' &&
                !(url.protocol === 'http:' && url.hostname === 'localhost'))
                return false;
            return true;
        });
    }
    async addCookies(cookies, origins) {
        const originUrls = (origins ?? []).map(x => new url_1.URL(x));
        const parsedCookies = [];
        for (const cookie of cookies) {
            (0, utils_1.assert)(typeof cookie.name === 'string', 'Cookie should have a name');
            (0, utils_1.assert)(!cookie.partitionKeyOpaque, 'Cannot restore an opaque cookie partition');
            (0, utils_1.assert)(cookie.value !== undefined && cookie.value !== null, 'Cookie should have a value');
            (0, utils_1.assert)(cookie.domain || cookie.url, 'Cookie should have a domain or url');
            let expires = cookie.expires ?? -1;
            if (expires && typeof expires === 'string') {
                if (expires === '-1') {
                    expires = undefined;
                }
                else if (expires.match(/^[.\d]+$/)) {
                    expires = parseFloat(expires);
                    if (expires > 1e10)
                        expires /= 1e3;
                }
                else {
                    expires = new Date(expires).getTime() / 1e3;
                }
            }
            else if (expires && expires instanceof Date) {
                expires = expires.getTime() / 1e3;
            }
            if (typeof cookie.expires === 'number' && cookie.expires > 1e10)
                expires = cookie.expires / 1e3;
            // CDP originally typed partition keys as strings. Modern browsers
            // return an object which must round-trip without dropping the partition.
            const cookieToSend = {
                ...cookie,
                expires: expires,
            };
            const domain = cookie.domain;
            // (the assert above means a cookie without a url has a domain)
            if (!cookieToSend.url && domain) {
                cookieToSend.url = `http${cookie.secure ? 's' : ''}://${domain.replace(/^\./, '')}${cookie.path || '/'}`;
                const match = originUrls.find(x => {
                    return (matchesCookieHost(x.hostname, domain) && (!cookie.secure || x.protocol === 'https:'));
                });
                if (match)
                    cookieToSend.url = match.href;
            }
            // chrome won't allow same site not for non-secure cookies
            if (cookie.secure === undefined &&
                cookieToSend.url?.startsWith('https:') &&
                cookie.sameSite === 'None')
                cookieToSend.secure = true;
            if (!cookieToSend.secure && cookie.sameSite === 'None') {
                delete cookieToSend.sameSite;
            }
            parsedCookies.push(cookieToSend);
        }
        await this.sendWithBrowserDevtoolsSession('Storage.setCookies', {
            cookies: parsedCookies,
            browserContextId: this.id,
        });
    }
    sendWithBrowserDevtoolsSession(method, params = {}) {
        return this.browser.devtoolsSession.send(method, params, this);
    }
    cleanup() {
        this.devtoolsSessionLogger = undefined;
        this.workersById.clear();
        this.pagesById.clear();
        this.pagesByTabId.clear();
        this.lastOpenedPage = undefined;
        this.createdTargetIds.clear();
        this.pageOptionsByTargetId.clear();
        this.pageHooks.clear();
        this.attachedTargetIds.clear();
        this.targetsById.clear();
        this.devtoolsSessionsById.clear();
        this.waitForPageAttachedById.clear();
        this.creatingTargetPromises.length = 0;
        // release the marker (it can hold the session's command history); nothing reads it after close
        this.commandMarker = null;
    }
    onPageTargetGone(targetId) {
        const page = this.pagesById.get(targetId);
        if (!page)
            return;
        this.pagesById.delete(targetId);
        this.pagesByTabId.delete(page.tabId);
        if (this.lastOpenedPage === page) {
            this.lastOpenedPage = undefined;
            for (const candidate of this.pagesById.values()) {
                if (!candidate.isClosed)
                    this.lastOpenedPage = candidate;
            }
        }
        if (!page.isClosed)
            page.didClose();
        if (this.pagesById.size === 0) {
            this.emit('all-pages-closed');
        }
    }
}
exports.default = BrowserContext;
function matchesCookieHost(host, domain) {
    domain = domain.toLowerCase();
    if (!domain.startsWith('.'))
        return host === domain;
    return host === domain.slice(1) || host.endsWith(domain);
}
//# sourceMappingURL=BrowserContext.js.map