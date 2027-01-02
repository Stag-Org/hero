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
var _Tab_instances, _Tab_hero, _Tab_mainFrameEnvironment, _Tab_frameEnvironments, _Tab_coreTabPromise, _Tab_callsiteLocator, _Tab_coreTabOrReject_get, _Tab_getOrCreateFrameEnvironment, _Tab_getRefreshedFrameEnvironments;
Object.defineProperty(exports, "__esModule", { value: true });
exports.getElementCoreFrame = getElementCoreFrame;
exports.getCoreTab = getCoreTab;
exports.createTab = createTab;
const StateMachine_1 = __importDefault(require("@stag-org/awaited-dom/base/StateMachine"));
const addGlobalInstance_1 = __importDefault(require("@stag-org/commons/lib/addGlobalInstance"));
const Resource_1 = __importStar(require("./Resource"));
const AwaitedEventTarget_1 = __importDefault(require("./AwaitedEventTarget"));
const FrameEnvironment_1 = __importDefault(require("./FrameEnvironment"));
const FileChooser_1 = __importDefault(require("./FileChooser"));
const internal_1 = require("./internal");
const awaitedPathState = (0, StateMachine_1.default)();
class Tab extends AwaitedEventTarget_1.default {
    get [(_Tab_hero = new WeakMap(), _Tab_mainFrameEnvironment = new WeakMap(), _Tab_frameEnvironments = new WeakMap(), _Tab_coreTabPromise = new WeakMap(), _Tab_callsiteLocator = new WeakMap(), _Tab_instances = new WeakSet(), _Tab_coreTabOrReject_get = function _Tab_coreTabOrReject_get() {
        return __classPrivateFieldGet(this, _Tab_coreTabPromise, "f").then(x => {
            if (x instanceof Error)
                throw x;
            return x;
        });
    }, internal_1.InternalPropertiesSymbol)]() {
        return {
            coreTabPromise: __classPrivateFieldGet(this, _Tab_coreTabPromise, "f"),
        };
    }
    constructor(hero, coreTabPromise, callsiteLocator) {
        super(() => {
            return { target: coreTabPromise };
        });
        _Tab_instances.add(this);
        _Tab_hero.set(this, void 0);
        _Tab_mainFrameEnvironment.set(this, void 0);
        _Tab_frameEnvironments.set(this, void 0);
        _Tab_coreTabPromise.set(this, void 0);
        _Tab_callsiteLocator.set(this, void 0);
        __classPrivateFieldSet(this, _Tab_hero, hero, "f");
        coreTabPromise = coreTabPromise.then(tab => {
            if (tab instanceof Error)
                throw tab;
            return tab;
        });
        const mainFrame = coreTabPromise.then(x => x.mainFrameEnvironment);
        // Lazy accessors must preserve the startup error even when nobody reads a frame.
        void mainFrame.catch(() => null);
        __classPrivateFieldSet(this, _Tab_mainFrameEnvironment, new FrameEnvironment_1.default(hero, this, mainFrame), "f");
        __classPrivateFieldSet(this, _Tab_frameEnvironments, [__classPrivateFieldGet(this, _Tab_mainFrameEnvironment, "f")], "f");
        __classPrivateFieldSet(this, _Tab_coreTabPromise, coreTabPromise, "f");
        __classPrivateFieldSet(this, _Tab_callsiteLocator, callsiteLocator, "f");
        async function sendToTab(pluginId, ...args) {
            return (await coreTabPromise).commandQueue.run('Tab.runPluginCommand', pluginId, args);
        }
        for (const clientPlugin of hero[internal_1.InternalPropertiesSymbol].clientPlugins) {
            if (clientPlugin.onTab)
                clientPlugin.onTab(hero, this, sendToTab);
        }
    }
    get tabId() {
        return __classPrivateFieldGet(this, _Tab_instances, "a", _Tab_coreTabOrReject_get).then(x => x.tabId);
    }
    get lastCommandId() {
        // a tab's queue always has the session's command counter
        return __classPrivateFieldGet(this, _Tab_instances, "a", _Tab_coreTabOrReject_get).then(x => x.commandQueue.lastCommandId ?? 0);
    }
    get url() {
        return this.mainFrameEnvironment.url;
    }
    get isPaintingStable() {
        return this.mainFrameEnvironment.isPaintingStable;
    }
    get isDomContentLoaded() {
        return this.mainFrameEnvironment.isDomContentLoaded;
    }
    get isAllContentLoaded() {
        return this.mainFrameEnvironment.isAllContentLoaded;
    }
    get mainFrameEnvironment() {
        return __classPrivateFieldGet(this, _Tab_mainFrameEnvironment, "f");
    }
    get cookieStorage() {
        return this.mainFrameEnvironment.cookieStorage;
    }
    get frameEnvironments() {
        return __classPrivateFieldGet(this, _Tab_instances, "m", _Tab_getRefreshedFrameEnvironments).call(this);
    }
    get document() {
        return this.mainFrameEnvironment.document;
    }
    get localStorage() {
        return this.mainFrameEnvironment.localStorage;
    }
    get sessionStorage() {
        return this.mainFrameEnvironment.sessionStorage;
    }
    get Request() {
        return this.mainFrameEnvironment.Request;
    }
    // METHODS
    findResource(filter, options) {
        return Resource_1.default.findLatest(this, filter, options);
    }
    findResources(filter, options) {
        return Resource_1.default.findAll(this, filter, options);
    }
    async fetch(request, init) {
        return await this.mainFrameEnvironment.fetch(request, init);
    }
    async getFrameEnvironment(element) {
        const { awaitedPath, awaitedOptions } = awaitedPathState.getState(element);
        const elementCoreFrame = await awaitedOptions.coreFrame;
        if (elementCoreFrame.coreTab !== (await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f"))) {
            throw new Error('The frame element belongs to another tab');
        }
        const frameMeta = await elementCoreFrame.getChildFrameEnvironment(awaitedPath.toJSON());
        if (!frameMeta)
            return null;
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        return await __classPrivateFieldGet(this, _Tab_instances, "m", _Tab_getOrCreateFrameEnvironment).call(this, coreTab.getCoreFrameForMeta(frameMeta));
    }
    getComputedStyle(element, pseudoElement) {
        return this.mainFrameEnvironment.getComputedStyle(element, pseudoElement);
    }
    async goto(href, options) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_instances, "a", _Tab_coreTabOrReject_get);
        const resource = await coreTab.goto(href, options);
        return (0, Resource_1.createResource)(Promise.resolve(coreTab), resource);
    }
    /**
     * Waits for a challenge page in this tab (an interstitial such as Cloudflare's "Just a moment...", or a widget
     * such as Turnstile) to clear. Interstitials are waited out; a widget's checkbox is clicked once with
     * human-emulated input. Resolves with null if the tab shows no challenge. Never retries.
     */
    async waitForChallenge(options) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_instances, "a", _Tab_coreTabOrReject_get);
        return await coreTab.waitForChallenge(options);
    }
    /** Every challenge page this tab ran into, and how each ended. */
    async getChallenges() {
        const coreTab = await __classPrivateFieldGet(this, _Tab_instances, "a", _Tab_coreTabOrReject_get);
        return await coreTab.getChallenges();
    }
    async goBack(options) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        return coreTab.goBack(options);
    }
    async goForward(options) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        return coreTab.goForward(options);
    }
    async reload(options) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        const resource = await coreTab.reload(options);
        return (0, Resource_1.createResource)(Promise.resolve(coreTab), resource);
    }
    async getJsValue(path, options) {
        return await this.mainFrameEnvironment.getJsValue(path, options);
    }
    // @deprecated 2021-04-30: Replaced with getComputedVisibility
    async isElementVisible(element) {
        return await this.getComputedVisibility(element).then(x => x.isVisible);
    }
    async getComputedVisibility(node) {
        return await this.mainFrameEnvironment.getComputedVisibility(node);
    }
    querySelector(selector) {
        return this.mainFrameEnvironment.querySelector(selector);
    }
    querySelectorAll(selector) {
        return this.mainFrameEnvironment.querySelectorAll(selector);
    }
    xpathSelector(xpath, orderedNodeResults = false) {
        return this.mainFrameEnvironment.xpathSelector(xpath, orderedNodeResults);
    }
    xpathSelectorAll(xpath, orderedNodeResults = false) {
        return this.mainFrameEnvironment.xpathSelectorAll(xpath, orderedNodeResults);
    }
    async takeScreenshot(options) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        return coreTab.takeScreenshot(options);
    }
    async waitForFileChooser(options) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        const prompt = await coreTab.waitForFileChooser(options);
        const coreFrame = coreTab.frameEnvironmentsById.get(prompt.frameId);
        if (!coreFrame)
            throw new Error(`The file chooser opened in an unknown frame (${prompt.frameId})`);
        return new FileChooser_1.default(Promise.resolve(coreFrame), prompt);
    }
    async waitForPaintingStable(options) {
        return await this.mainFrameEnvironment.waitForPaintingStable(options);
    }
    async waitForLoad(status, options) {
        return await this.mainFrameEnvironment.waitForLoad(status, options);
    }
    async waitForState(state, options = { timeoutMs: 30e3 }) {
        const callstack = new Error().stack.slice(8);
        const callsitePath = __classPrivateFieldGet(this, _Tab_callsiteLocator, "f").getCurrent();
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        return await coreTab.waitForState(state, options, { callstack, callsitePath });
    }
    async validateState(state) {
        const callsitePath = __classPrivateFieldGet(this, _Tab_callsiteLocator, "f").getCurrent();
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        return coreTab.validateState(state, callsitePath);
    }
    async registerFlowHandler(name, state, handlerFn) {
        const callsitePath = __classPrivateFieldGet(this, _Tab_callsiteLocator, "f").getCurrent();
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        await coreTab.registerFlowHandler(name, state, handlerFn, callsitePath);
    }
    async triggerFlowHandlers() {
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        const coreResult = await coreTab.triggerFlowHandlers();
        return {
            triggeredFlowHandler: coreResult.triggeredFlowHandler?.name,
            matchedFlowHandlers: coreResult.matchedFlowHandlers.map(handler => handler.name),
        };
    }
    async flowCommand(commandFn, optionsOrExitState) {
        const callsitePath = __classPrivateFieldGet(this, _Tab_callsiteLocator, "f").getCurrent();
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        let exitState;
        let options;
        if (optionsOrExitState) {
            if (typeof optionsOrExitState === 'function')
                exitState = { all: optionsOrExitState };
            else if ('all' in optionsOrExitState)
                exitState = optionsOrExitState;
            else {
                if ('maxRetries' in optionsOrExitState) {
                    options = { maxRetries: optionsOrExitState.maxRetries };
                }
                if ('exitState' in optionsOrExitState) {
                    exitState = optionsOrExitState.exitState;
                }
            }
        }
        return await coreTab.runFlowCommand(commandFn, exitState, callsitePath, options);
    }
    waitForResource(filter, options) {
        return Resource_1.default.waitForOne(this, filter, options);
    }
    waitForResources(filter, options) {
        return Resource_1.default.waitForMany(this, filter, options);
    }
    async waitForElement(element, options) {
        return await this.mainFrameEnvironment.waitForElement(element, options);
    }
    async waitForLocation(trigger, options) {
        return await this.mainFrameEnvironment.waitForLocation(trigger, options);
    }
    async waitForMillis(millis) {
        const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
        await coreTab.waitForMillis(millis);
    }
    focus() {
        return __classPrivateFieldGet(this, _Tab_hero, "f").focusTab(this);
    }
    async close() {
        await __classPrivateFieldGet(this, _Tab_hero, "f").closeTab(this);
    }
    toJSON() {
        // return empty so we can avoid infinite "stringifying" in the test runner
        return {
            type: this.constructor.name,
        };
    }
}
_Tab_getOrCreateFrameEnvironment = async function _Tab_getOrCreateFrameEnvironment(coreFrame) {
    const frameEnvironments = __classPrivateFieldGet(this, _Tab_frameEnvironments, "f");
    for (const frameEnvironment of frameEnvironments) {
        const frameId = await frameEnvironment.frameId;
        if (frameId === coreFrame.frameId)
            return frameEnvironment;
    }
    const frameEnvironment = new FrameEnvironment_1.default(__classPrivateFieldGet(this, _Tab_hero, "f"), this, Promise.resolve(coreFrame));
    frameEnvironments.push(frameEnvironment);
    return frameEnvironment;
}, _Tab_getRefreshedFrameEnvironments = async function _Tab_getRefreshedFrameEnvironments() {
    const coreTab = await __classPrivateFieldGet(this, _Tab_coreTabPromise, "f");
    const coreFrames = await coreTab.getCoreFrameEnvironments();
    const newFrameIds = coreFrames.map(x => x.frameId);
    for (const frameEnvironment of [...__classPrivateFieldGet(this, _Tab_frameEnvironments, "f")]) {
        const id = await frameEnvironment.frameId;
        // remove frames that are gone
        if (!newFrameIds.includes(id)) {
            const idx = __classPrivateFieldGet(this, _Tab_frameEnvironments, "f").indexOf(frameEnvironment);
            __classPrivateFieldGet(this, _Tab_frameEnvironments, "f").splice(idx, 1);
        }
    }
    await Promise.all(coreFrames.map(x => __classPrivateFieldGet(this, _Tab_instances, "m", _Tab_getOrCreateFrameEnvironment).call(this, x)));
    return __classPrivateFieldGet(this, _Tab_frameEnvironments, "f");
};
exports.default = Tab;
(0, addGlobalInstance_1.default)(Tab);
function getElementCoreFrame(element) {
    return awaitedPathState.getState(element).awaitedOptions.coreFrame;
}
function getCoreTab(tab) {
    return tab[internal_1.InternalPropertiesSymbol].coreTabPromise.then(x => {
        if (x instanceof Error)
            throw x;
        return x;
    });
}
// CREATE
function createTab(hero, coreTab, callsiteLocator) {
    return new Tab(hero, coreTab, callsiteLocator);
}
//# sourceMappingURL=Tab.js.map