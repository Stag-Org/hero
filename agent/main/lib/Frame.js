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
var _Frame_framesManager;
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const Timer_1 = __importDefault(require("@stag-org/commons/lib/Timer"));
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const url_1 = require("url");
const ProtocolError_1 = __importDefault(require("../errors/ProtocolError"));
const ConsoleMessage_1 = __importStar(require("./ConsoleMessage"));
const contextIdFromObjectId_1 = __importDefault(require("./contextIdFromObjectId"));
const FrameNavigations_1 = __importDefault(require("./FrameNavigations"));
const FrameNavigationsObserver_1 = __importDefault(require("./FrameNavigationsObserver"));
const FrameOutOfProcess_1 = __importDefault(require("./FrameOutOfProcess"));
const FramesManager_1 = require("./FramesManager");
const Interactor_1 = __importDefault(require("./Interactor"));
const JsPath_1 = require("./JsPath");
const MouseListener_1 = __importDefault(require("./MouseListener"));
const NavigationLoader_1 = require("./NavigationLoader");
const ContextNotFoundCode = -32000;
const InPageNavigationLoaderPrefix = 'inpage';
class Frame extends eventUtils_1.TypedEventEmitter {
    get id() {
        return this.internalFrame.id;
    }
    get name() {
        return this.internalFrame.name ?? '';
    }
    get parentId() {
        return this.internalFrame.parentId;
    }
    // the URL of the document the frame committed, as Chrome reports it: no fragment, data: left as is, and not changed
    // by pushState or a hash change
    get documentUrl() {
        return this.internalFrame?.url || undefined;
    }
    get documentLoaderId() {
        return this.internalFrame?.loaderId;
    }
    get isDefaultUrl() {
        return !this.url || this.url === ':' || this.url === FramesManager_1.DEFAULT_PAGE;
    }
    get securityOrigin() {
        if (!this.activeLoader?.isNavigationComplete || this.isDefaultUrl)
            return '';
        let origin = this.internalFrame.securityOrigin;
        if (!origin || origin === '://') {
            if (!this.url || this.url.startsWith('about:'))
                return '';
            this.internalFrame.securityOrigin = new url_1.URL(this.url).origin;
            origin = this.internalFrame.securityOrigin ?? '';
        }
        return origin;
    }
    get isAttached() {
        return this.checkIfAttached();
    }
    get activeLoader() {
        if (!this.activeLoaderId)
            return undefined;
        return this.navigationLoadersById[this.activeLoaderId];
    }
    get childFrames() {
        const list = [];
        for (const value of __classPrivateFieldGet(this, _Frame_framesManager, "f").activeFrames) {
            if (value.parentId === this.id)
                list.push(value);
        }
        return list;
    }
    get page() {
        return __classPrivateFieldGet(this, _Frame_framesManager, "f")?.page;
    }
    get hooks() {
        return this.page.browserContext.hooks;
    }
    get defaultContextId() {
        this._defaultContextId ??= this.lookupDefaultContextId().catch(error => {
            this._defaultContextId = undefined;
            throw error;
        });
        return this._defaultContextId;
    }
    get isolatedContextId() {
        const isolatedContextId = (this._isolatedContextId ??= this.createIsolatedWorld().catch(error => {
            this._isolatedContextId = undefined;
            throw error;
        }));
        return isolatedContextId;
    }
    constructor(framesManager, internalFrame, devtoolsSession, logger, checkIfAttached, parentFrame) {
        super();
        this.didSwapOutOfProcess = false;
        this.navigationLoadersById = {};
        this.pendingNewDocumentScripts = [];
        _Frame_framesManager.set(this, void 0);
        this.waitTimeouts = [];
        this.isClosing = false;
        this.inPageCounter = 0;
        this.events = new EventSubscriber_1.default();
        this.devtoolsNodeIdByNodePointerId = {};
        const idTracker = framesManager.page.browserContext.idTracker;
        idTracker.frameId += 1;
        this.frameId = idTracker.frameId;
        __classPrivateFieldSet(this, _Frame_framesManager, framesManager, "f");
        this.devtoolsSession = devtoolsSession;
        this.logger = logger.createChild(module, { frameId: this.frameId });
        this.navigations = new FrameNavigations_1.default(this, this.logger);
        this.navigationsObserver = new FrameNavigationsObserver_1.default(this.navigations);
        this.jsPath = new JsPath_1.JsPath(this, this.logger);
        this.parentFrame = parentFrame;
        this.interactor = new Interactor_1.default(this);
        this.checkIfAttached = checkIfAttached;
        this.setEventsToLog(this.logger, ['frame-navigated']);
        this.storeEventsWithoutListeners = true;
        this.onAttached(internalFrame);
        // A target can already have a committed page when the client first connects.
        if (this.url?.startsWith('http'))
            this.initialDocumentId = this.activeLoaderId;
    }
    async updateDevtoolsSession(devtoolsSession) {
        if (this.devtoolsSession === devtoolsSession)
            return;
        this.resetContextIds();
        this.devtoolsSession = devtoolsSession;
        if (devtoolsSession === __classPrivateFieldGet(this, _Frame_framesManager, "f").devtoolsSession ||
            devtoolsSession === this.parentFrame?.devtoolsSession) {
            this.outOfProcess = undefined;
            return;
        }
        this.outOfProcess = new FrameOutOfProcess_1.default(this.page, this);
        if (!this.url) {
            this.defaultLoaderId = this.activeLoaderId;
        }
        await this.outOfProcess.initialize();
    }
    isOopif() {
        return !!this.outOfProcess;
    }
    close(error) {
        this.isClosing = true;
        const cancelMessage = 'Cancel Pending Promise. Frame closed.';
        this.cancelPendingEvents(cancelMessage);
        error ??= new IPendingWaitEvent_1.CanceledPromiseError(cancelMessage);
        Timer_1.default.expireAll(this.waitTimeouts, error);
        this.navigationsObserver.cancelWaiting(cancelMessage);
        this.activeLoader?.setNavigationResult(error);
        this.defaultContextCreated?.reject(error);
        this.closedWithError = error;
        this.events.close();
    }
    async runPendingNewDocumentScripts() {
        if (this.closedWithError)
            throw this.closedWithError;
        if (this.activeLoaderId !== this.defaultLoaderId &&
            this.activeLoaderId !== this.initialDocumentId)
            return;
        if (this.parentId)
            return;
        const newDocumentScripts = [
            ...__classPrivateFieldGet(this, _Frame_framesManager, "f").pendingNewDocumentScripts,
            ...this.pendingNewDocumentScripts,
        ];
        if (newDocumentScripts.length) {
            const scripts = [...newDocumentScripts];
            __classPrivateFieldGet(this, _Frame_framesManager, "f").pendingNewDocumentScripts.length = 0;
            if (this.closedWithError || !this.devtoolsSession.isConnected())
                return;
            await Promise.all(scripts.map(async (script) => {
                if (this.closedWithError || !this.devtoolsSession.isConnected())
                    return;
                const contextId = await this.waitForContextId(script.isolated);
                return this.devtoolsSession
                    .send('Runtime.evaluate', {
                    expression: script.script,
                    contextId,
                })
                    .catch(err => {
                    if (this.closedWithError || err instanceof IPendingWaitEvent_1.CanceledPromiseError)
                        return;
                    this.logger.warn('NewDocumentScriptError', { err });
                });
            }));
        }
    }
    async evaluate(expression, options) {
        const cancelMessage = 'Cancel Pending Promise. Frame closed.';
        if (this.isClosing) {
            throw new IPendingWaitEvent_1.CanceledPromiseError(cancelMessage);
        }
        // can't run javascript if active dialog!
        if (this.page.activeDialog) {
            throw new Error('Cannot run frame.evaluate while an active dialog is present!!');
        }
        if (this.closedWithError)
            throw this.closedWithError;
        if (!this.parentId) {
            await this.runPendingNewDocumentScripts();
        }
        const isolateFromWebPageEnvironment = options?.isolateFromWebPageEnvironment ?? false;
        let contextId;
        try {
            // We only need to find context id when running in isolated mode, or in a frame other than the main frame.
            if (isolateFromWebPageEnvironment || this !== this.page?.mainFrame) {
                contextId = await this.waitForContextId(isolateFromWebPageEnvironment);
                if (!contextId) {
                    const notFound = new Error('Could not find a valid context for this request');
                    notFound.code = ContextNotFoundCode;
                    throw notFound;
                }
            }
            const result = await this.devtoolsSession.send('Runtime.evaluate', {
                expression,
                contextId,
                returnByValue: options?.returnByValue ?? true,
                includeCommandLineAPI: options?.includeCommandLineAPI ?? false,
                awaitPromise: options?.shouldAwaitExpression ?? true,
            }, this, { timeoutMs: options?.timeoutMs });
            return readEvaluationResult(this.devtoolsSession, result);
        }
        catch (err) {
            if (this.isClosing) {
                throw new IPendingWaitEvent_1.CanceledPromiseError(cancelMessage);
            }
            const failure = err.remoteError ?? err;
            if (failure.code === ContextNotFoundCode &&
                /cannot find (?:default execution )?context|execution context was destroyed|could not find a valid context/i.test(failure.message)) {
                this.resetContextIds();
                // A changed context earns one implicit retry only on the initial attempt.
                let retries = options?.retriesWaitingForLoad;
                if (retries === undefined) {
                    const activeContextId = await this.waitForContextId(isolateFromWebPageEnvironment);
                    retries = activeContextId && activeContextId !== contextId ? 1 : 0;
                }
                if (retries > 0) {
                    // Cannot find context with specified id (ie, could be reloading or unloading)
                    return this.evaluate(expression, {
                        ...(options ?? {}),
                        retriesWaitingForLoad: retries - 1,
                    });
                }
                throw new IPendingWaitEvent_1.CanceledPromiseError('The page context to evaluate javascript was not found');
            }
            throw err;
        }
    }
    async waitForLoad(options) {
        if (this.isOopif() && !this.url) {
            if (!this.isAttached)
                throw new IPendingWaitEvent_1.CanceledPromiseError('Frame detached before navigation');
            await this.waitOn('frame-navigated', undefined, options?.timeoutMs ?? 60e3);
        }
        return await this.navigationsObserver.waitForLoad(options?.loadStatus ?? Location_1.LoadStatus.JavascriptReady, options);
    }
    async waitForLocation(trigger, options) {
        const timer = new Timer_1.default(options?.timeoutMs ?? 60e3, this.waitTimeouts);
        const navigation = await timer.waitForPromise(this.navigationsObserver.waitForLocation(trigger, options), `Timeout waiting for location ${trigger}`);
        await new Promise(setImmediate);
        await timer.waitForPromise(this.navigationsObserver.waitForNavigationResourceId(navigation), `Timeout waiting for location ${trigger}`);
        return navigation;
    }
    click(jsPathOrSelector, verification) {
        let jsPath = jsPathOrSelector;
        if (typeof jsPath === 'string')
            jsPath = ['document', ['querySelector', jsPathOrSelector]];
        return this.interact([{ command: 'click', mousePosition: jsPath, verification }]);
    }
    async interact(...interactionGroups) {
        // Keep the existing overhead allowance in addition to the requested work.
        // The default typing pace can consume 150 ms per character.
        let budget = 120e3;
        for (const group of interactionGroups) {
            for (const step of group) {
                if (step.command === 'waitForMillis')
                    budget += Math.max(0, step.delayMillis || 0);
                if (step.command !== 'type')
                    continue;
                const delay = Math.max(0, step.keyboardDelayBetween || 0);
                const perKey = Math.max(200, delay + Math.max(0, step.keyboardKeyupDelay || 0));
                const commands = step.keyboardCommands ?? [];
                for (const key of commands)
                    budget += perKey * ('string' in key ? key.string.length : 1);
                budget += delay * Math.max(0, commands.length - 1);
            }
        }
        const timeoutMs = Math.min(budget, 0x7fffffff);
        await this.navigationsObserver.waitForLoad(Location_1.LoadStatus.JavascriptReady, {
            timeoutMs: 120e3,
            doNotIncrementMarker: true,
        });
        const interactionResolvable = new Resolvable_1.default(timeoutMs, 'Timed out waiting for frame interaction after ' + timeoutMs + 'ms');
        const registered = {
            timeout: interactionResolvable.timeout,
            reject: interactionResolvable.reject,
        };
        this.waitTimeouts.push(registered);
        const cancelForNavigation = new IPendingWaitEvent_1.CanceledPromiseError('Frame navigated');
        const cancelOnNavigate = (event) => {
            // A route change can move focus while a string is still being entered.
            // Preserve in-document navigation for other interaction steps.
            if (event.navigatedInDocument && !this.interactor.isTyping(interactionResolvable))
                return;
            interactionResolvable.reject(cancelForNavigation);
        };
        let frameCancelEvent;
        try {
            frameCancelEvent = this.events.on(this, 'frame-navigated', cancelOnNavigate);
            this.interactor.play(interactionGroups, interactionResolvable);
            await interactionResolvable.promise;
        }
        catch (error) {
            if (error === cancelForNavigation)
                return;
            if (error instanceof IPendingWaitEvent_1.CanceledPromiseError && this.isClosing)
                return;
            throw error;
        }
        finally {
            if (frameCancelEvent)
                this.events.off(frameCancelEvent);
            const index = this.waitTimeouts.indexOf(registered);
            if (index >= 0)
                this.waitTimeouts.splice(index, 1);
            if (registered.timeout)
                clearTimeout(registered.timeout);
        }
    }
    async waitForScrollStop(timeoutMs) {
        return await MouseListener_1.default.waitForScrollStop(this, timeoutMs);
    }
    async getWindowOffset() {
        return await MouseListener_1.default.getWindowOffset(this);
    }
    async getNodePointerId(devtoolsObjectId) {
        return await this.evaluateOnNode(devtoolsObjectId, 'NodeTracker.watchNode(this)');
    }
    async getFrameElementNodePointerId() {
        const frameElementNodeId = await this.getFrameElementDevtoolsNodeId();
        if (!frameElementNodeId)
            return undefined;
        return this.requireParentFrame().getNodePointerId(frameElementNodeId);
    }
    // get absolute x/y coordinates of frame container element relative to page
    async getContainerOffset() {
        if (!this.parentId)
            return { x: 0, y: 0 };
        const parentFrame = this.requireParentFrame();
        const parentOffset = await parentFrame.getContainerOffset();
        const frameElementNodeId = await this.getFrameElementDevtoolsNodeId();
        if (!frameElementNodeId)
            throw new Error(`Could not find the element of frame ${this.id}`);
        const thisOffset = await parentFrame.evaluateOnNode(frameElementNodeId, `(() => {
      const rect = this.getBoundingClientRect();
      const style = getComputedStyle(this);
      return { x:rect.x + this.clientLeft + (parseFloat(style.paddingLeft)||0), y:rect.y + this.clientTop + (parseFloat(style.paddingTop)||0) };
 })()`);
        if (!thisOffset)
            throw new IPendingWaitEvent_1.CanceledPromiseError('The frame closed while reading its offset');
        return {
            x: thisOffset.x + parentOffset.x,
            y: thisOffset.y + parentOffset.y,
        };
    }
    outerHTML() {
        return this.evaluate(`(() => {
  let retVal = '';
  if (document.doctype)
    retVal = new XMLSerializer().serializeToString(document.doctype);
  if (document.documentElement)
    retVal += document.documentElement.outerHTML;
  return retVal;
})()`, {
            shouldAwaitExpression: false,
            retriesWaitingForLoad: 1,
            isolateFromWebPageEnvironment: this.page.installJsPathIntoIsolatedContext,
        });
    }
    async waitForLifecycleEvent(event = 'load', loaderId, timeoutMs = 30e3) {
        event ??= 'load';
        timeoutMs ??= 30e3;
        const deadline = Date.now() + timeoutMs;
        await this.waitForNavigationLoader(loaderId, timeoutMs);
        const loader = loaderId ? this.navigationLoadersById[loaderId] : this.activeLoader;
        if (loader?.lifecycle[event])
            return;
        await this.waitOn('frame-lifecycle', x => {
            if (loaderId && x.loader.id !== loaderId)
                return false;
            return x.name === event;
        }, Math.max(1, deadline - Date.now()));
    }
    async setFileInputFiles(nodePointerId, files) {
        const objectId = this.devtoolsNodeIdByNodePointerId[nodePointerId];
        await this.devtoolsSession.send('DOM.setFileInputFiles', {
            objectId,
            files,
        }, this);
    }
    async evaluateOnNode(devtoolsObjectId, expression) {
        if (this.closedWithError)
            throw this.closedWithError;
        try {
            const result = await this.devtoolsSession.send('Runtime.callFunctionOn', {
                functionDeclaration: `function executeRemoteFn() {
        return ${expression};
      }`,
                returnByValue: true,
                objectId: devtoolsObjectId,
            }, this);
            return readEvaluationResult(this.devtoolsSession, result);
        }
        catch (err) {
            if (err instanceof IPendingWaitEvent_1.CanceledPromiseError)
                return;
            throw err;
        }
    }
    async getFrameElementDevtoolsNodeId() {
        try {
            const parentFrame = this.parentFrame;
            if (!parentFrame || this.frameElementDevtoolsNodeId)
                return this.frameElementDevtoolsNodeId;
            const pending = parentFrame.devtoolsSession
                .send('DOM.getFrameOwner', { frameId: this.id }, this)
                .then(owner => parentFrame.resolveDevtoolsNodeId(owner.backendNodeId, this.page?.installJsPathIntoIsolatedContext ?? true));
            this.frameElementDevtoolsNodeId = pending;
            const clear = () => {
                if (this.frameElementDevtoolsNodeId === pending)
                    this.frameElementDevtoolsNodeId = undefined;
            };
            void pending.then(id => {
                if (!id)
                    clear();
            }, clear);
            return await pending;
        }
        catch (error) {
            // ignore errors looking this up
            this.logger.info('Failed to lookup isolated node', {
                frameId: this.id,
                error,
            });
        }
    }
    async resolveDevtoolsNodeId(backendNodeId, resolveInIsolatedContext = true) {
        const result = await this.devtoolsSession.send('DOM.resolveNode', {
            backendNodeId,
            executionContextId: await this.waitForContextId(resolveInIsolatedContext),
        }, this);
        const objectId = result.object.objectId;
        if (!objectId)
            throw new Error(`DOM.resolveNode gave no object for backend node ${backendNodeId}`);
        return objectId;
    }
    async trackBackendNodeAsNodePointer(backendNodeId) {
        const devtoolsNodeId = await this.resolveDevtoolsNodeId(backendNodeId);
        const nodePointerId = await this.getNodePointerId(devtoolsNodeId);
        if (nodePointerId !== undefined)
            this.devtoolsNodeIdByNodePointerId[nodePointerId] = devtoolsNodeId;
        return nodePointerId;
    }
    /////// NAVIGATION ///////////////////////////////////////////////////////////////////////////////////////////////////
    initiateNavigation(url, loaderId) {
        this.waitTimeouts.length = 0;
        this.defaultContextCreated = undefined;
        // chain current listeners to new promise
        this.setLoader(loaderId, url);
    }
    requestedNavigation(url, reason, disposition) {
        this.navigationReason = reason;
        this.disposition = disposition;
        // disposition options: currentTab, newTab, newWindow, download
        this.navigations.updateNavigationReason(url, reason);
        this.emit('frame-requested-navigation', { frame: this, url, reason });
    }
    onAttached(internalFrame) {
        if (this.internalFrame?.loaderId !== internalFrame.loaderId)
            this.resetContextIds();
        this.internalFrame = internalFrame;
        this.updateUrl();
        if (!internalFrame.loaderId)
            return;
        // if we this is the first loader and url is default, this is the first loader
        if (this.isDefaultUrl &&
            !this.defaultLoaderId &&
            Object.keys(this.navigationLoadersById).length === 0) {
            this.defaultLoaderId = internalFrame.loaderId;
        }
        this.setLoader(internalFrame.loaderId);
        if (this.url || internalFrame.unreachableUrl) {
            // if this is a loaded frame, just count it as loaded. it shouldn't fail
            this.navigationLoadersById[internalFrame.loaderId].setNavigationResult(internalFrame.url);
        }
    }
    onNavigated(frame, navigatedEvent) {
        this.resetContextIds();
        this.jsPath.resetDocument();
        this.internalFrame = frame;
        this.updateUrl();
        const loader = this.navigationLoadersById[frame.loaderId] ?? this.activeLoader;
        if (frame.unreachableUrl) {
            loader.setNavigationResult(new Error(`Unreachable url for navigation "${frame.unreachableUrl}"`));
        }
        else {
            loader.setNavigationResult(frame.url);
        }
        if (this.parentId &&
            frame.url === 'about:srcdoc' &&
            this.navigations.top?.loaderId !== loader.id) {
            // Inline documents have a loader and lifecycle events but no network request.
            const entry = this.navigations.onNavigationRequested('newFrame', this.url ?? frame.url, 0, loader.id);
            if (entry) {
                entry.finalUrl = this.url ?? frame.url;
                entry.resourceIdResolvable.resolve(-1);
                this.navigations.setPageReady(entry, Date.now());
            }
        }
        else if (this.isDefaultUrl && this.parentId && !this.navigations.top) {
            // (an unset url is Chrome's empty frame url)
            const top = this.navigations.onNavigationRequested('newFrame', this.url ?? '', 0, loader.id);
            if (top)
                this.navigations.setPageReady(top, Date.now());
        }
        if (navigatedEvent.type === 'BackForwardCacheRestore') {
            // Cached loaders already exist, so setLoader will not reactivate them.
            this.activeLoaderId = loader.id;
            this.navigations.onNavigationRequested('goForwardOrBack', this.url ?? '', this.page.browserContext.commandMarker.lastId, loader.id);
        }
        this.emit('frame-navigated', { frame: this, loaderId: frame.loaderId });
    }
    onNavigatedWithinDocument(url) {
        if (this.url === url) {
            // History entries can differ only in state. A requested traversal still needs
            // an acknowledgement, without a new document or a synthetic URL change.
            const action = this.navigations.initiatedUserAction?.reason;
            if (this.activeLoaderId && (action === 'goBack' || action === 'goForward')) {
                this.navigations.initiatedUserAction = undefined;
                this.emit('frame-navigated', {
                    frame: this,
                    navigatedInDocument: true,
                    loaderId: this.activeLoaderId,
                });
            }
            return;
        }
        // we're using params on about:blank, so make sure to strip for url
        if (url.startsWith(FramesManager_1.DEFAULT_PAGE))
            url = FramesManager_1.DEFAULT_PAGE;
        // CDP already identified the same document. Opaque origins such as
        // about:srcdoc serialize to "null", which cannot be used as a URL prefix.
        const isDomLoaded = this.activeLoader?.lifecycle?.DOMContentLoaded;
        this.url = url;
        const loaderId = `${InPageNavigationLoaderPrefix}${(this.inPageCounter += 1)}`;
        this.setLoader(loaderId, url);
        this.activeLoader?.setNavigationResult(url);
        if (isDomLoaded)
            this.activeLoader.markLoaded();
        this.navigations.onNavigationRequested('inPage', this.url, this.page.browserContext.commandMarker.lastId, loaderId);
        this.emit('frame-navigated', { frame: this, navigatedInDocument: true, loaderId });
    }
    /////// LIFECYCLE ////////////////////////////////////////////////////////////////////////////////////////////////////
    onStoppedLoading() {
        if (!this.startedLoaderId)
            return;
        const loader = this.navigationLoadersById[this.startedLoaderId];
        loader?.onStoppedLoading();
    }
    async waitForDefaultLoader() {
        const defaultLoader = this.defaultLoaderId
            ? this.navigationLoadersById[this.defaultLoaderId]
            : undefined;
        const hasLoaderError = await defaultLoader?.navigationResolver;
        if (hasLoaderError instanceof Error)
            throw hasLoaderError;
        await this.page.isReady;
    }
    async waitForNavigationLoader(loaderId, timeoutMs) {
        const deadline = Date.now() + (timeoutMs ?? 60e3);
        if (!loaderId) {
            loaderId = this.activeLoaderId;
            if (loaderId === this.defaultLoaderId) {
                // wait for an actual frame to load
                const frameLoader = await this.waitOn('frame-loader-created', undefined, timeoutMs ?? 60e3);
                loaderId = frameLoader.loaderId;
            }
        }
        const loader = loaderId ? this.navigationLoadersById[loaderId] : undefined;
        if (!loader)
            return;
        // A known loader can still be waiting for commitment. Bound this caller without
        // rejecting the shared resolver used by other navigation consumers.
        const timer = new Timer_1.default(Math.max(1, deadline - Date.now()), this.waitTimeouts);
        try {
            const outcome = await timer.waitForPromise(loader.navigationResolver.promise, 'Timeout waiting for navigation commitment');
            if (outcome instanceof Error)
                throw outcome;
        }
        finally {
            timer.clear();
        }
    }
    onLifecycleEvent(name, timestamp, pageLoaderId) {
        const loaderId = pageLoaderId ?? this.activeLoaderId;
        if (name === 'init' && pageLoaderId) {
            this.defaultLoaderId ??= pageLoaderId;
            if (loaderId && this.defaultLoaderId && loaderId !== this.defaultLoaderId) {
                const defaultLoader = this.navigationLoadersById[this.defaultLoaderId];
                if (!defaultLoader.isNavigationComplete) {
                    defaultLoader.navigationResolver.resolve(FramesManager_1.DEFAULT_PAGE);
                }
            }
            // if the active loader never initiates before this new one, we should notify
            const activeLoader = this.activeLoader;
            if (activeLoader &&
                this.activeLoaderId !== pageLoaderId &&
                !activeLoader.lifecycle.init &&
                !activeLoader.isNavigationComplete) {
                // match chrome error if navigation is intercepted
                activeLoader.setNavigationResult(new IPendingWaitEvent_1.CanceledPromiseError('net::ERR_ABORTED'));
            }
            this.startedLoaderId = pageLoaderId;
        }
        // no loader yet: nothing to record (this used to throw a TypeError)
        if (!loaderId)
            return;
        if (!this.navigationLoadersById[loaderId]) {
            this.setLoader(loaderId);
        }
        this.navigationLoadersById[loaderId].onLifecycleEvent(name);
        if (loaderId !== this.activeLoaderId) {
            let checkLoaderForInPage = false;
            for (const [historicalLoaderId, loader] of Object.entries(this.navigationLoadersById)) {
                if (loaderId === historicalLoaderId) {
                    checkLoaderForInPage = true;
                }
                if (checkLoaderForInPage && historicalLoaderId.startsWith(InPageNavigationLoaderPrefix)) {
                    loader.onLifecycleEvent(name);
                    this.triggerLifecycleEvent(name, loader, timestamp);
                }
            }
        }
        if (loaderId !== this.defaultLoaderId ||
            this.navigationLoadersById[loaderId].url === 'about:srcdoc') {
            this.triggerLifecycleEvent(name, this.navigationLoadersById[loaderId], timestamp);
        }
    }
    toJSON() {
        return {
            id: this.id,
            parentId: this.parentId,
            name: this.name,
            url: this.url,
            navigationReason: this.navigationReason,
            disposition: this.disposition,
            activeLoader: this.activeLoader,
        };
    }
    async waitForContextId(isolatedFromWebPageEnvironment) {
        if (isolatedFromWebPageEnvironment) {
            return await this.isolatedContextId;
        }
        return await this.defaultContextId;
    }
    /**
     * Finds the id of this frame's main-world execution context without switching the Runtime domain on (#38).
     * Runtime.enable replays the page's buffered console messages, which runs page hooks such as
     * Error.prepareStackTrace, so a page could notice the lookup. Instead, get a handle to an object in the main world
     * and read the context id from the handle's id.
     */
    async lookupDefaultContextId() {
        const devtoolsSession = this.devtoolsSession;
        let objectId;
        if (!this.parentFrame || this.parentFrame.devtoolsSession !== devtoolsSession) {
            // The root frame of its devtools session (a main frame, or an out-of-process iframe): an evaluation without a
            // context id runs in its main world. idOnly returns a handle without serializing (or describing) the object.
            const evaluation = await devtoolsSession.send('Runtime.evaluate', {
                expression: 'globalThis',
                serializationOptions: { serialization: 'idOnly' },
            }, this);
            if (evaluation.exceptionDetails) {
                throw ConsoleMessage_1.default.exceptionToError(evaluation.exceptionDetails);
            }
            const globalObjectId = evaluation.result.objectId;
            if (!globalObjectId)
                throw new Error('Runtime.evaluate gave no object for globalThis');
            objectId = globalObjectId;
        }
        else {
            // A child frame in the same process: resolving its document node without a context id returns a handle in
            // the document's main world.
            const owner = await devtoolsSession.send('DOM.getFrameOwner', { frameId: this.id }, this);
            const { node } = await devtoolsSession.send('DOM.describeNode', { backendNodeId: owner.backendNodeId }, this);
            const documentBackendNodeId = node.contentDocument?.backendNodeId;
            if (!documentBackendNodeId) {
                const notFound = new Error('The frame has no document yet');
                notFound.code = ContextNotFoundCode;
                throw notFound;
            }
            const resolved = await devtoolsSession.send('DOM.resolveNode', { backendNodeId: documentBackendNodeId }, this);
            const documentObjectId = resolved.object.objectId;
            if (!documentObjectId)
                throw new Error('DOM.resolveNode gave no object for the frame document');
            objectId = documentObjectId;
        }
        devtoolsSession.send('Runtime.releaseObject', { objectId }).catch(() => null);
        return (0, contextIdFromObjectId_1.default)(objectId);
    }
    resetContextIds() {
        this._defaultContextId = undefined;
        this._isolatedContextId = undefined;
    }
    setLoader(loaderId, url) {
        if (!loaderId)
            return;
        if (loaderId === this.activeLoaderId)
            return;
        if (this.navigationLoadersById[loaderId])
            return;
        this.activeLoaderId = loaderId;
        this.logger.info('Queuing new navigation loader', {
            loaderId,
            frameId: this.id,
        });
        this.navigationLoadersById[loaderId] = new NavigationLoader_1.NavigationLoader(loaderId, this.logger);
        if (url)
            this.navigationLoadersById[loaderId].url = url;
        this.emit('frame-loader-created', {
            frame: this,
            loaderId,
        });
    }
    requireParentFrame() {
        if (!this.parentFrame)
            throw new Error(`Frame ${this.id} has no parent frame`);
        return this.parentFrame;
    }
    async createIsolatedWorld() {
        try {
            if (!this.isAttached)
                return;
            // If an isolated world with the same worldName already exists chromium will reuse that world,
            // so calling this multiple times is safe, and can be used as creative way to get id of existing context.
            // We need this because our isolated world is created with `Page.addScriptToEvaluateOnNewDocument`
            // of which we don't know the contextId (since we are running with Runtime disabled to prevent detection).
            const isolatedWorld = await this.devtoolsSession.send('Page.createIsolatedWorld', {
                frameId: this.id,
                worldName: FramesManager_1.ISOLATED_WORLD,
                // param is misspelled in protocol
                grantUniveralAccess: true,
            }, this);
            const { executionContextId } = isolatedWorld;
            this.getFrameElementDevtoolsNodeId().catch(() => null);
            return executionContextId;
        }
        catch (error) {
            if (error instanceof IPendingWaitEvent_1.CanceledPromiseError) {
                return;
            }
            if (error instanceof ProtocolError_1.default) {
                // 32000 code means frame doesn't exist, see if we just missed timing
                if (error.remoteError?.code === ContextNotFoundCode) {
                    if (!this.isAttached)
                        return;
                }
            }
            this.logger.warn('Failed to create isolated world.', {
                frameId: this.id,
                error,
            });
        }
    }
    updateUrl() {
        if (this.internalFrame.url) {
            this.url = this.internalFrame.url + (this.internalFrame.urlFragment ?? '');
            if (this.url.startsWith('data:') && !this.url.startsWith('data://')) {
                this.url = `data://${this.url.substr('data:'.length)}`;
            }
        }
        else {
            this.url = undefined;
        }
    }
    triggerLifecycleEvent(name, loader, timestamp) {
        const lowerEventName = name.toLowerCase();
        let status;
        if (lowerEventName === 'load')
            status = Location_1.LoadStatus.AllContentLoaded;
        else if (lowerEventName === 'domcontentloaded')
            status = Location_1.LoadStatus.DomContentLoaded;
        if (status) {
            this.navigations.onLoadStatusChanged(status, loader.url ?? this.url ?? '', loader.id, timestamp);
        }
        this.emit('frame-lifecycle', { frame: this, name, loader, timestamp });
    }
}
_Frame_framesManager = new WeakMap();
exports.default = Frame;
function readEvaluationResult(session, response) {
    const { result, exceptionDetails } = response;
    try {
        if (exceptionDetails)
            throw ConsoleMessage_1.default.exceptionToError(exceptionDetails);
        return (0, ConsoleMessage_1.remoteValue)(result);
    }
    finally {
        // Chrome may identify the same object in both the result and the exception.
        const exception = exceptionDetails?.exception;
        if (result?.objectId)
            session.disposeRemoteObject(result);
        if (exception?.objectId && exception.objectId !== result?.objectId)
            session.disposeRemoteObject(exception);
    }
}
//# sourceMappingURL=Frame.js.map