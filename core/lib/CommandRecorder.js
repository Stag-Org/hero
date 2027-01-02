"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const Tab_1 = __importDefault(require("./Tab"));
const { log } = (0, Logger_1.default)(module);
class CommandRecorder {
    constructor(owner, session, tabId, frameId, fns) {
        this.tabId = tabId;
        this.frameId = frameId;
        this.fnNames = new Set();
        this.fnMap = new Map();
        this.isClosed = false;
        this.owner = owner;
        this.session = session;
        const methods = owner;
        for (const fn of fns) {
            // used for bypassing recording
            methods[`___${fn.name}`] = fn.bind(owner);
            this.fnMap.set(fn.name, fn.bind(owner));
            methods[fn.name] = this.runCommandFn.bind(this, fn.name);
            this.fnNames.add(fn.name);
        }
        this.logger = log.createChild(module, {
            tabId,
            sessionId: session.id,
            frameId,
        });
    }
    // A terminal session close releases the database before the wrapped method returns.
    finishSessionClose(error) {
        this.pendingClose?.(error);
    }
    cleanup() {
        this.isClosed = true;
        this.session = null;
        this.owner = null;
        this.fnMap.clear();
    }
    // resolves undefined once the recorder is cleaned up
    async runCommandFn(functionName, ...args) {
        if (this.isClosed)
            return;
        const commandFn = this.fnMap.get(functionName);
        if (!this.fnNames.has(functionName) || !commandFn)
            throw new Error(`Unsupported function requested ${functionName}`);
        const { session, owner } = this;
        if (session === null || owner === null)
            return;
        const commands = session.commands;
        // retrieve before any async loop deferrals
        const meta = commands.presetMeta;
        session.commands.presetMeta = null;
        const shouldWait = !owner.shouldWaitForCommandLock || owner.shouldWaitForCommandLock(functionName);
        if (shouldWait)
            await commands.waitForCommandLock();
        let tabId = this.tabId;
        const frameId = this.frameId;
        if (!tabId && args.length && args[0] instanceof Tab_1.default) {
            tabId = args[0].id;
        }
        const tab = tabId ? session.getTab(tabId) : undefined;
        const frame = tab?.getFrameEnvironment(frameId) ?? session.getLastActiveTab()?.mainFrameEnvironment;
        const commandMeta = commands.create(tabId, frameId, frame?.navigations?.top?.id, functionName, args, meta);
        commands.willRunCommand(commandMeta);
        tab?.willRunCommand(commandMeta);
        const id = this.logger.info('Command.run', commandMeta);
        let finished = false;
        const finish = (value) => {
            if (finished)
                return;
            finished = true;
            if (this.pendingClose === finish)
                this.pendingClose = undefined;
            const mainFrame = frame ?? (tab ?? session.getLastActiveTab())?.mainFrameEnvironment;
            commands.onFinished(commandMeta, value, mainFrame?.navigations?.top?.id);
        };
        if (owner === session && functionName === 'close')
            this.pendingClose ??= finish;
        let result;
        try {
            commands.onStart(commandMeta, Date.now());
            const value = await commandFn.call(owner, ...args);
            result = value;
            return value;
        }
        catch (err) {
            result = err;
            throw err;
        }
        finally {
            finish(result);
            this.logger.stats('Command.done', { id: commandMeta.id, result, parentLogId: id });
        }
    }
}
exports.default = CommandRecorder;
//# sourceMappingURL=CommandRecorder.js.map