"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ISOLATED_WORLD = exports.DEFAULT_PAGE = void 0;
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const utils_1 = require("@stag-org/commons/lib/utils");
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const Frame_1 = __importDefault(require("./Frame"));
const InjectedScripts_1 = __importDefault(require("./InjectedScripts"));
const ShadowRootTracker_1 = __importDefault(require("./ShadowRootTracker"));
const IsolatedCallbacks_1 = __importDefault(require("./IsolatedCallbacks"));
const Resources_1 = __importDefault(require("./Resources"));
const Console_1 = require("./Console");
exports.DEFAULT_PAGE = 'about:blank';
exports.ISOLATED_WORLD = '__agent_world__';
class FramesManager extends eventUtils_1.TypedEventEmitter {
    get main() {
        // the main frame is recorded before isReady resolves; callers wait for it
        return this.framesById.get(this.mainFrameId);
    }
    get activeFrames() {
        return Array.from(this.attachedFrameIds)
            .map(x => this.framesById.get(x))
            .filter((x) => !!x);
    }
    get resources() {
        return this.page.browserContext.resources;
    }
    constructor(page, devtoolsSession) {
        super();
        this.framesById = new Map();
        this.framesByFrameId = new Map();
        this.pendingNewDocumentScripts = [];
        this.onFrameCreatedResourceEventsByFrameId = {};
        this.attachedFrameIds = new Set();
        this.events = new EventSubscriber_1.default();
        this.pageCallbacks = new Map();
        this.frameReadiness = new WeakMap();
        // Set by close(). Frame events that were already waiting on isReady are dropped after it, because the
        // page clears its browser context right after closing this manager.
        this.isClosed = false;
        this.page = page;
        this.networkManager = page.networkManager;
        this.domStorageTracker = page.domStorageTracker;
        this.logger = page.logger.createChild(module);
        this.devtoolsSession = devtoolsSession;
        (0, utils_1.bindFunctions)(this);
        this.console = new Console_1.Console(devtoolsSession, this.page.browserContext.secretKey);
        this.shadowRoots = new ShadowRootTracker_1.default(this.logger);
        this.isolatedCallbacks = new IsolatedCallbacks_1.default(this.logger);
        this.events.on(page, 'resource-will-be-requested', this.onResourceWillBeRequested);
        this.events.on(page, 'resource-was-requested', this.onResourceWasRequested);
        this.events.on(page, 'resource-loaded', this.onResourceLoaded);
        this.events.on(page, 'resource-failed', this.onResourceFailed);
        this.events.on(page, 'navigation-response', this.onNavigationResourceResponse);
        this.events.on(this.console, 'callback-received', this.onCallbackReceived);
        this.events.on(this.console, 'page-message', this.onPageConsoleMessage);
        this.events.on(this.isolatedCallbacks, 'callback-received', this.onCallbackReceived);
        this.events.on(this.networkManager, 'internal-request', (event) => {
            const url = event.request.request.url;
            if (this.console.isConsoleRegisterUrl(url) && event.request.frameId) {
                this.console.registerFrameId(url, event.request.frameId);
            }
        });
    }
    initialize(devtoolsSession) {
        this.events.group(devtoolsSession.id, this.events.on(devtoolsSession, 'Page.frameNavigated', this.onFrameNavigated.bind(this, devtoolsSession)), this.events.on(devtoolsSession, 'Page.navigatedWithinDocument', this.onFrameNavigatedWithinDocument.bind(this, devtoolsSession)), this.events.on(devtoolsSession, 'Page.frameRequestedNavigation', this.onFrameRequestedNavigation.bind(this, devtoolsSession)), this.events.on(devtoolsSession, 'Page.frameDetached', this.onFrameDetached.bind(this, devtoolsSession)), this.events.on(devtoolsSession, 'Page.frameAttached', this.onFrameAttached.bind(this, devtoolsSession)), this.events.on(devtoolsSession, 'Page.frameStoppedLoading', this.onFrameStoppedLoading.bind(this, devtoolsSession)), this.events.on(devtoolsSession, 'Runtime.bindingCalled', event => this.isolatedCallbacks.onBindingCalled(devtoolsSession, event)), this.events.on(devtoolsSession, 'Page.lifecycleEvent', this.onLifecycleEvent.bind(this, devtoolsSession)));
        const id = devtoolsSession.id;
        this.events.once(devtoolsSession, 'disconnected', () => {
            this.events.endGroup(id);
            this.isolatedCallbacks.forgetSession(devtoolsSession);
        });
        const ready = new Promise(async (resolve, reject) => {
            try {
                const [framesResponse, , readyStateResult] = await Promise.all([
                    devtoolsSession.send('Page.getFrameTree'),
                    devtoolsSession.send('Page.enable'),
                    devtoolsSession
                        .send('Runtime.evaluate', {
                        expression: 'document.readyState',
                    })
                        .catch(() => {
                        return {
                            result: {
                                value: null,
                            },
                        };
                    }),
                    devtoolsSession.send('Page.setLifecycleEventsEnabled', { enabled: true }),
                    InjectedScripts_1.default.install(this, devtoolsSession, this.onDomPaintEvent),
                ]);
                this.recurseFrameTree(devtoolsSession, framesResponse.frameTree);
                resolve();
                for (const frame of this.framesById.values()) {
                    if (frame.devtoolsSession === devtoolsSession)
                        void this.isolatedCallbacks.install(frame);
                }
                if (this.main.securityOrigin && !this.main.activeLoader?.lifecycle?.load) {
                    // sometimes we get a new anchor link that already has an initiated frame. If that's the case, newDocumentScripts won't trigger.
                    // NOTE: we DON'T want this to trigger for internal pages (':', 'about:blank')
                    await this.main.runPendingNewDocumentScripts();
                    void this.isolatedCallbacks.install(this.main);
                    // A readiness sample belongs to the root of the reported tree,
                    // which may itself be an iframe. Only the page can complete its load.
                    const source = framesResponse.frameTree.frame;
                    const main = this.main;
                    if (devtoolsSession !== this.devtoolsSession || source.id !== main.id)
                        return;
                    const readyState = readyStateResult.result?.value;
                    const loaderId = source.loaderId;
                    const loadName = readyState === 'interactive'
                        ? 'DOMContentLoaded'
                        : readyState === 'complete'
                            ? 'load'
                            : undefined;
                    if (loadName) {
                        setImmediate(() => {
                            if (!this.isClosed && this.main === main && main.activeLoaderId === loaderId) {
                                main.onLifecycleEvent(loadName, undefined, loaderId);
                            }
                        });
                    }
                }
            }
            catch (error) {
                if (error instanceof IPendingWaitEvent_1.CanceledPromiseError) {
                    resolve();
                    return;
                }
                reject(error);
            }
        });
        if (devtoolsSession === this.devtoolsSession)
            this.isReady = ready;
        this.frameReadiness.set(devtoolsSession, ready.then(() => true, () => false));
        return ready;
    }
    reset() {
        for (const frame of this.framesById.values()) {
            if (frame.parentId) {
                this.framesByFrameId.delete(frame.frameId);
                this.framesById.delete(frame.id);
                frame.close();
            }
        }
        this.pendingNewDocumentScripts.length = 0;
        this.onFrameCreatedResourceEventsByFrameId = {};
    }
    close(error) {
        this.isClosed = true;
        this.events.close();
        this.shadowRoots.close();
        this.cancelPendingEvents('FramesManager closed');
        for (const frame of this.framesById.values()) {
            frame.close(error);
        }
        this.framesById.clear();
        this.framesByFrameId.clear();
    }
    async addNewDocumentScript(script, installInIsolatedScope = true, callbacks, devtoolsSession) {
        devtoolsSession ??= this.devtoolsSession;
        let consoleReady;
        if (callbacks && installInIsolatedScope) {
            script = this.isolatedCallbacks.injectCallbackIntoScript(script);
        }
        else if (callbacks) {
            // Main-world callbacks still travel as console messages, which a page can observe (#41). Hero's own scripts
            // have none; the Console domain is only switched on when a plugin registers one.
            // Not awaited yet: a new iframe's process resumes right after its setup commands are sent, so the script must
            // be sent with them to run in the iframe's first document.
            consoleReady = this.console.initialize(devtoolsSession);
            consoleReady.catch(() => null);
            script = this.console.injectCallbackIntoScript(script);
        }
        if (callbacks) {
            for (const [name, onCallbackFn] of Object.entries(callbacks)) {
                if (onCallbackFn) {
                    if (this.pageCallbacks.has(name) && this.pageCallbacks.get(name) !== onCallbackFn)
                        throw new Error(`Duplicate page callback registered ${name}`);
                    this.pageCallbacks.set(name, onCallbackFn);
                }
            }
        }
        const [installedScript] = await Promise.all([
            devtoolsSession.send('Page.addScriptToEvaluateOnNewDocument', {
                source: script,
                worldName: installInIsolatedScope ? exports.ISOLATED_WORLD : undefined,
            }),
            consoleReady,
        ]);
        // Registrations for a child session must not be replayed in the main document.
        if (devtoolsSession !== this.devtoolsSession)
            return installedScript;
        this.pendingNewDocumentScripts.push({
            script,
            isolated: installInIsolatedScope,
            identifier: installedScript.identifier,
            session: devtoolsSession,
        });
        // sometimes we get a new anchor link that already has an initiated frame. If that's the case, newDocumentScripts won't trigger.
        // NOTE: we DON'T want this to trigger for internal pages (':', 'about:blank')
        if (this.main?.url?.startsWith('http')) {
            await this.main.runPendingNewDocumentScripts();
            if (callbacks && installInIsolatedScope)
                void this.isolatedCallbacks.install(this.main);
        }
        return installedScript;
    }
    checkForResolvedNavigation(browserRequestId, resource, error) {
        if (resource.type !== 'Document' || resource.isRedirect)
            return false;
        for (const frame of this.framesById.values()) {
            const matchingResource = frame.navigations.pendingResourceId(browserRequestId, resource.request?.url, resource.response?.url);
            if (matchingResource) {
                frame.navigations.onResourceLoaded(matchingResource, resource.id, resource.response?.statusCode, error);
                return true;
            }
        }
        return false;
    }
    frameWithPendingNavigation(browserRequestId, requestedUrl, finalUrl) {
        for (const frame of this.framesById.values()) {
            const isMatch = frame.navigations.pendingResourceId(browserRequestId, requestedUrl, finalUrl);
            if (isMatch)
                return frame;
        }
        return null;
    }
    clearChildFrames() {
        for (const [id, childFrame] of this.framesById) {
            if (id !== this.mainFrameId && !this.attachedFrameIds.has(id)) {
                this.framesById.delete(id);
                this.framesByFrameId.delete(childFrame.frameId);
                try {
                    childFrame.close();
                }
                catch (error) {
                    if (!(error instanceof IPendingWaitEvent_1.CanceledPromiseError)) {
                        this.logger.warn('Error closing frame after navigation', {
                            error,
                            id,
                            url: childFrame.url,
                        });
                    }
                }
            }
        }
    }
    async onFrameTargetAttached(devtoolsSession, target) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        const frame = this.framesById.get(target.targetId);
        if (frame) {
            await frame.updateDevtoolsSession(devtoolsSession);
        }
    }
    /////// EXECUTION CONTEXT ////////////////////////////////////////////////////
    getSecurityOrigins() {
        const origins = [];
        for (const frame of this.framesById.values()) {
            if (this.attachedFrameIds.has(frame.id)) {
                const origin = frame.securityOrigin;
                if (origin && !origins.some(x => x.origin === origin)) {
                    origins.push({ origin, frameId: frame.id });
                }
            }
        }
        return origins;
    }
    async waitForFrame(frameDetails, url, isInitiatingNavigation = false) {
        await this.isReady;
        const { frameId, loaderId } = frameDetails;
        const frame = this.framesById.get(frameId);
        if (!frame)
            throw new Error(`Unknown frame ${frameId}`);
        if (isInitiatingNavigation) {
            frame.initiateNavigation(url, loaderId);
        }
        await frame.waitForNavigationLoader(loaderId);
    }
    /////// FRAMES ///////////////////////////////////////////////////////////////
    async onFrameNavigated(devtoolsSession, navigatedEvent) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        if (this.isClosed)
            return;
        const startUrl = this.main?.url;
        const previousLoader = this.framesById.get(navigatedEvent.frame.id)?.documentLoaderId;
        const frame = this.recordFrame(devtoolsSession, navigatedEvent.frame);
        // if main frame, clear out other frames
        if (!frame.parentId) {
            if (startUrl !== navigatedEvent.frame.url) {
                this.attachedFrameIds.clear();
                this.attachedFrameIds.add(frame.id);
            }
            this.clearChildFrames();
        }
        else if (previousLoader && previousLoader !== navigatedEvent.frame.loaderId) {
            this.detachDescendants(frame.id);
            this.clearChildFrames();
        }
        frame.onNavigated(navigatedEvent.frame, navigatedEvent);
        void this.isolatedCallbacks.install(frame);
        this.emit('frame-navigated', { frame, loaderId: navigatedEvent.frame.loaderId });
        if (!frame.isDefaultUrl && !frame.parentId && devtoolsSession === this.devtoolsSession) {
            this.pendingNewDocumentScripts.length = 0;
        }
        this.domStorageTracker.track(frame.securityOrigin);
    }
    async onFrameStoppedLoading(devtoolsSession, event) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        const { frameId } = event;
        this.framesById.get(frameId)?.onStoppedLoading();
    }
    async onFrameRequestedNavigation(devtoolsSession, navigatedEvent) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        const { frameId, url, reason, disposition } = navigatedEvent;
        this.framesById.get(frameId)?.requestedNavigation(url, reason, disposition);
    }
    async onFrameNavigatedWithinDocument(devtoolsSession, navigatedEvent) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        const { frameId, url } = navigatedEvent;
        this.framesById.get(frameId)?.onNavigatedWithinDocument(url);
    }
    detachDescendants(parentId) {
        // Remote descendants may never send individual detach events.
        const children = new Map();
        for (const frame of this.framesById.values()) {
            if (!frame.parentId)
                continue;
            const siblings = children.get(frame.parentId) ?? [];
            siblings.push(frame.id);
            children.set(frame.parentId, siblings);
        }
        const subtree = new Set([parentId]);
        for (const id of subtree) {
            for (const child of children.get(id) ?? []) {
                this.attachedFrameIds.delete(child);
                subtree.add(child);
            }
        }
    }
    async onFrameDetached(devtoolsSession, frameDetachedEvent) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        const { frameId, reason } = frameDetachedEvent;
        const parentId = this.framesById.get(frameId)?.parentId;
        if (reason === 'remove' &&
            // This is a local -> remote frame transtion, where
            // Page.frameDetached arrives after Target.attachedToTarget.
            // We've already handled the new target and frame reattach - nothing to do here.
            (devtoolsSession === this.devtoolsSession ||
                (parentId !== undefined &&
                    devtoolsSession === this.framesById.get(parentId)?.devtoolsSession))) {
            this.detachDescendants(frameId);
            this.attachedFrameIds.delete(frameId);
            this.clearChildFrames();
        }
        else if (reason === 'swap') {
            const frame = this.framesById.get(frameId);
            if (frame) {
                frame.didSwapOutOfProcess = true;
                frame.activeLoader?.setNavigationResult();
            }
        }
    }
    async onFrameAttached(devtoolsSession, frameAttachedEvent) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        if (this.isClosed)
            return;
        const { frameId, parentFrameId } = frameAttachedEvent;
        const frame = this.framesById.get(frameId);
        if (frame) {
            if (devtoolsSession && frame.isOopif()) {
                // If an OOP iframes becomes a normal iframe again
                // it is first attached to the parent page before
                // the target is removed.
                await frame.updateDevtoolsSession(devtoolsSession);
            }
            return;
        }
        this.recordFrame(devtoolsSession, { id: frameId, parentId: parentFrameId });
        this.attachedFrameIds.add(frameId);
    }
    async onLifecycleEvent(devtoolsSession, event) {
        if ((await this.frameReadiness.get(devtoolsSession)) === false)
            return;
        if (this.isClosed)
            return;
        const { frameId, name, loaderId, timestamp } = event;
        const eventTime = this.networkManager.monotonicTimeToUnix(timestamp);
        const frame = this.recordFrame(devtoolsSession, { id: frameId, loaderId });
        frame.onLifecycleEvent(name, eventTime, loaderId);
        // Documents that never raise Page.frameNavigated (eg, the first about:blank of a frame) get the callback binding
        // here. Installing is a no-op when the frame's isolated world already has it.
        if (name === 'DOMContentLoaded' || name === 'load')
            void this.isolatedCallbacks.install(frame);
        this.domStorageTracker.track(frame.securityOrigin);
    }
    onDomPaintEvent(payload, frame) {
        const { event, timestamp, url } = JSON.parse(payload);
        const frameId = frame.frameId;
        void (this.isReady ?? Promise.resolve()).then(() => {
            const coreFrame = this.framesByFrameId.get(frameId);
            coreFrame?.navigations.onDomPaintEvent(event, url, timestamp);
            return null;
        });
    }
    recurseFrameTree(devtoolsSession, frameTree) {
        const { frame, childFrames } = frameTree;
        if (devtoolsSession === this.devtoolsSession) {
            // Descendants in the page session are still child frames.
            if (!frame.parentId)
                this.mainFrameId = frame.id;
            this.recordFrame(devtoolsSession, frame, true);
        }
        else if (!this.framesById.has(frame.id)) {
            this.recordFrame(devtoolsSession, frame, true);
        }
        this.attachedFrameIds.add(frame.id);
        if (!childFrames)
            return;
        for (const childFrame of childFrames) {
            this.recurseFrameTree(devtoolsSession, childFrame);
        }
    }
    recordFrame(devtoolsSession, newFrame, isFrameTreeRecurse = false) {
        const { id, parentId } = newFrame;
        const existingFrame = this.framesById.get(id);
        if (existingFrame) {
            const frame = existingFrame;
            if (isFrameTreeRecurse || (frame.isOopif() && newFrame.url))
                frame.onAttached(newFrame);
            this.domStorageTracker.track(frame.securityOrigin);
            return frame;
        }
        const parentFrame = parentId ? (this.framesById.get(parentId) ?? null) : null;
        const frame = new Frame_1.default(this, newFrame, devtoolsSession, this.logger, () => this.attachedFrameIds.has(id), parentFrame);
        this.framesById.set(id, frame);
        this.framesByFrameId.set(frame.frameId, frame);
        this.emit('frame-created', { frame, loaderId: newFrame.loaderId });
        this.replayMissedResourceEventsAfterFrameAttached(frame);
        this.domStorageTracker.track(frame.securityOrigin);
        return frame;
    }
    // MERGE FROM Tab.ts. Needs to be sorted out
    replayMissedResourceEventsAfterFrameAttached(frame) {
        const resourceEvents = this.onFrameCreatedResourceEventsByFrameId[frame.id];
        if (resourceEvents) {
            for (const { event: resourceEvent, type } of resourceEvents) {
                if (type === 'resource-will-be-requested')
                    this.onResourceWillBeRequested(resourceEvent);
                if (type === 'resource-was-requested')
                    this.onResourceWasRequested(resourceEvent);
                else if (type === 'navigation-response')
                    this.onNavigationResourceResponse(resourceEvent);
                else if (type === 'resource-loaded')
                    this.onResourceLoaded(resourceEvent);
                else if (type === 'resource-failed')
                    this.onResourceFailed(resourceEvent);
            }
        }
        delete this.onFrameCreatedResourceEventsByFrameId[frame.id];
    }
    getFrameForEventOrQueueForReady(type, event) {
        const frameId = event.frameId;
        if (!frameId)
            return undefined;
        const frame = this.framesById.get(frameId);
        if (!frame) {
            this.onFrameCreatedResourceEventsByFrameId[frameId] ??= [];
            const events = this.onFrameCreatedResourceEventsByFrameId[frameId];
            if (!events.some(x => x.event === event)) {
                events.push({ event, type });
            }
        }
        return frame;
    }
    onResourceWillBeRequested(event) {
        const lastCommandId = this.page.browserContext.commandMarker.lastId;
        const { resource, isDocumentNavigation, frameId, redirectedFromUrl } = event;
        const url = resource.url.href;
        const frame = frameId
            ? this.getFrameForEventOrQueueForReady('resource-will-be-requested', event)
            : this.main;
        if (!frame)
            return;
        const navigations = frame.navigations;
        if (isDocumentNavigation && !navigations.top) {
            navigations.onNavigationRequested('newFrame', url, lastCommandId, resource.browserRequestId, event.loaderId);
        }
        resource.hasUserGesture ||= navigations.didGotoUrl(url);
        this.resources.onBrowserWillRequest(this.page.tabId, frame.frameId, resource);
        if (isDocumentNavigation && !event.resource.browserCanceled) {
            navigations.onHttpRequested(url, lastCommandId, redirectedFromUrl, resource.browserRequestId, event.loaderId);
        }
    }
    onResourceWasRequested(event) {
        const frame = event.frameId
            ? this.getFrameForEventOrQueueForReady('resource-was-requested', event)
            : this.main;
        // if we didn't get a frame, don't keep going
        if (!frame)
            return;
        this.resources.onBrowserDidRequest(this.page.tabId, frame.frameId, event.resource);
    }
    onResourceLoaded(event) {
        const { resource, frameId, loaderId } = event;
        const frame = frameId
            ? this.getFrameForEventOrQueueForReady('resource-loaded', event)
            : this.main;
        this.resources.onBrowserDidRequest(this.page.tabId, frame?.frameId, resource);
        // if we didn't get a frame, don't keep going
        if (!frame)
            return;
        const pendingResourceId = frame.navigations.pendingResourceId(resource.browserRequestId, resource.url?.href, resource.responseUrl, event.loaderId);
        if (pendingResourceId) {
            if (resource.browserServedFromCache) {
                frame.navigations.onHttpResponded(resource.browserRequestId, resource.responseUrl ?? resource.url?.href, loaderId, resource.browserLoadedTime);
            }
            const existingResource = this.resources.getBrowserRequestLatestResource(resource.browserRequestId);
            if (existingResource) {
                frame.navigations.onResourceLoaded(pendingResourceId, existingResource.id, resource.status);
            }
        }
        const isKnownResource = this.resources.onBrowserResourceLoaded(this.page.tabId, resource);
        if (!isKnownResource &&
            (resource.browserServedFromCache ||
                resource.browserFulfilled ||
                ['blob:', 'file:', 'data:'].includes(resource.url?.protocol ?? '') ||
                !this.resources.hasRegisteredMitm)) {
            this.resources
                .createNewResourceIfUnseen(this.page.tabId, frame.frameId, resource, event.body)
                .then(meta => meta && this.checkForResolvedNavigation(resource.browserRequestId, meta))
                .catch(() => null);
        }
    }
    onResourceFailed(event) {
        const { resource } = event;
        const frame = resource.frameId ? this.framesById.get(resource.frameId) : undefined;
        // A failure carries its frame ID on the resource. Replay it behind any
        // request already waiting for this frame so the navigation exists first.
        if (!frame &&
            resource.frameId &&
            this.onFrameCreatedResourceEventsByFrameId[resource.frameId]) {
            this.getFrameForEventOrQueueForReady('resource-failed', {
                ...event,
                frameId: resource.frameId,
            });
            return;
        }
        const loadError = Resources_1.default.translateResourceError(resource);
        const resourceMeta = this.resources.onBrowserRequestFailed(this.page.tabId, frame?.frameId, resource, loadError);
        if (resourceMeta) {
            const browserRequestId = resource.browserRequestId;
            this.checkForResolvedNavigation(browserRequestId, resourceMeta, loadError);
        }
    }
    onNavigationResourceResponse(event) {
        const frame = event.frameId
            ? this.getFrameForEventOrQueueForReady('navigation-response', event)
            : this.main;
        if (!frame) {
            return;
        }
        frame.navigations.onHttpResponded(event.browserRequestId, event.url, event.loaderId, event.timestamp);
    }
    /**
     * Emit the page's own console messages as the page's 'console' event. Off unless called: it switches on the
     * Console domain, which a real browser never has and which a page may be able to detect (#41).
     */
    async relayConsoleMessages() {
        this.console.relayPageMessages = true;
        await this.console.initialize();
    }
    onPageConsoleMessage(message) {
        // Chrome's Console domain doesn't say which frame logged a message, only the document or script it came from:
        // use the attached frame showing that document, else the main frame. Chrome names the document by the URL it
        // committed, without the fragment, so compare that and not the frame's display url
        let frame = this.main;
        if (message.url) {
            const documentUrl = message.url.split('#')[0];
            for (const candidate of this.activeFrames) {
                if (candidate.documentUrl === documentUrl &&
                    candidate.devtoolsSession === this.devtoolsSession) {
                    frame = candidate;
                    break;
                }
            }
        }
        if (!frame)
            return;
        const location = message.url
            ? `${message.url}:${message.line ?? 0}:${message.column ?? 0}`
            : '';
        this.page.emit('console', {
            frameId: frame.frameId,
            type: message.level,
            message: message.text,
            location,
        });
    }
    async onCallbackReceived(event) {
        const callback = this.pageCallbacks.get(event.name);
        let frame = this.framesById.get(event.id);
        if (!frame) {
            // try again after ready
            await this.isReady;
            frame = this.framesById.get(event.id);
            if (!frame)
                return;
        }
        if (callback)
            await callback(event.payload, frame);
        this.page.emit('page-callback-triggered', {
            name: event.name,
            frameId: frame.frameId,
            payload: event.payload,
        });
    }
}
exports.default = FramesManager;
//# sourceMappingURL=FramesManager.js.map