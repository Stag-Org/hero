"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const TypedEventEmitter_1 = __importDefault(require("@stag-org/commons/lib/TypedEventEmitter"));
const FramesManager_1 = require("./FramesManager");
// biome-ignore lint/correctness/noUnusedVariables: named in the text of the function the page runs
const SCRIPT_PLACEHOLDER = '';
/**
 * Carries callbacks from scripts in the agent's isolated world to the agent over a DevTools binding (#41).
 *
 * Hero used to send them as console.debug messages, which needs the Console domain switched on, a registration
 * request to http://hero.localhost from the page, and a secret key in every message. Now each isolated world gets a
 * binding (Runtime.addBinding scoped to its execution context id), which raises Runtime.bindingCalled on the devtools
 * session without the Runtime domain switched on. The binding exists only in the isolated world, so page code can't
 * see or call it.
 *
 * A binding can only be added once a document's isolated world exists, after its new-document scripts started, so
 * calls made before then wait in a queue that is flushed when the binding is added.
 */
class IsolatedCallbacks extends TypedEventEmitter_1.default {
    constructor(logger) {
        super();
        this.logger = logger;
        this.frameIdByContext = new Map();
        this.installsByFrame = new WeakMap();
        const random = () => Math.random().toString(36).slice(2, 10);
        this.bindingName = `__ulx_cb_${random()}`;
        this.queueName = `__ulx_cbq_${random()}`;
    }
    forgetSession(devtoolsSession) {
        this.frameIdByContext.delete(devtoolsSession);
    }
    injectCallbackIntoScript(script) {
        const scriptFn = isolatedCallbackWrapper
            .toString()
            .replaceAll('BINDING_NAME', JSON.stringify(this.bindingName))
            .replaceAll('QUEUE_NAME', JSON.stringify(this.queueName))
            // Use function otherwise replace will try todo some magic
            .replace('SCRIPT_PLACEHOLDER', () => script);
        return `(${scriptFn})();`;
    }
    /**
     * Adds the binding to the frame's current isolated world (once per world) and delivers any queued calls.
     */
    install(frame) {
        const previous = this.installsByFrame.get(frame) ?? Promise.resolve();
        const install = previous.catch(() => null).then(() => this.runInstall(frame));
        this.installsByFrame.set(frame, install);
        return install;
    }
    onBindingCalled(devtoolsSession, event) {
        if (event.name !== this.bindingName)
            return;
        const frameId = this.frameIdByContext.get(devtoolsSession)?.get(event.executionContextId);
        if (!frameId)
            return;
        let data;
        try {
            data = JSON.parse(event.payload);
        }
        catch {
            return;
        }
        this.emit('callback-received', { id: frameId, name: data.name, payload: data.payload });
    }
    async runInstall(frame) {
        const devtoolsSession = frame.devtoolsSession;
        if (!devtoolsSession?.isConnected())
            return;
        try {
            const { executionContextId } = await devtoolsSession.send('Page.createIsolatedWorld', {
                frameId: frame.id,
                worldName: FramesManager_1.ISOLATED_WORLD,
                // param is misspelled in protocol
                grantUniveralAccess: true,
            });
            let frameIds = this.frameIdByContext.get(devtoolsSession);
            if (!frameIds) {
                frameIds = new Map();
                this.frameIdByContext.set(devtoolsSession, frameIds);
            }
            // A new renderer process can reuse the previous one's context id, and an earlier attempt can have failed, so
            // ask the world itself whether it has the binding
            const isKnownContext = frameIds.get(executionContextId) === frame.id;
            if (isKnownContext && (await this.flushQueue(devtoolsSession, executionContextId)))
                return;
            frameIds.set(executionContextId, frame.id);
            await devtoolsSession.send('Runtime.addBinding', {
                name: this.bindingName,
                executionContextId,
            });
            await this.flushQueue(devtoolsSession, executionContextId);
        }
        catch (error) {
            if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
                return;
            const message = String(error?.message ?? '');
            if (message.includes('Cannot find context') ||
                message.includes('Frame with the given id was not found') ||
                message.includes('Target closed') ||
                message.includes('Session closed')) {
                return;
            }
            this.logger.warn('IsolatedCallbacks.installError', { error, frameId: frame.id });
        }
    }
    /**
     * Delivers the calls a world has queued. Resolves false if the world has no binding to deliver them with.
     */
    async flushQueue(devtoolsSession, contextId) {
        const { result } = await devtoolsSession.send('Runtime.evaluate', {
            expression: `(() => {
        if (typeof window[${JSON.stringify(this.bindingName)}] !== 'function') return false;
        window[${JSON.stringify(this.queueName)}]?.flush();
        return true;
      })()`,
            contextId,
        });
        return result?.value === true;
    }
}
exports.default = IsolatedCallbacks;
/**
 * Stringified and wrapped around each isolated-world script that has callbacks. It gives the script a `callback`
 * function. Built-ins are looked up in the isolated world, which page code can't reach.
 */
function isolatedCallbackWrapper() {
    const bindingName = BINDING_NAME;
    const queueName = QUEUE_NAME;
    const win = window;
    if (!win[queueName]) {
        const pending = [];
        const newQueue = {
            send(message) {
                const binding = win[bindingName];
                if (typeof binding !== 'function' || pending.length) {
                    pending.push(message);
                    if (typeof binding === 'function')
                        this.flush();
                    return;
                }
                binding(message);
            },
            flush() {
                const binding = win[bindingName];
                if (typeof binding !== 'function')
                    return;
                while (pending.length)
                    binding(pending.shift());
            },
        };
        win[queueName] = newQueue;
    }
    // biome-ignore lint/correctness/noUnusedVariables: the script put in below calls it
    const callback = (name, payload) => {
        win[queueName].send(JSON.stringify({ name, payload }));
    };
    SCRIPT_PLACEHOLDER;
}
//# sourceMappingURL=IsolatedCallbacks.js.map