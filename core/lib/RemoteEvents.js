"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const RemoteEventTarget_1 = __importDefault(require("./RemoteEventTarget"));
class RemoteEvents {
    constructor(session, onCoreEvent) {
        this.session = session;
        this.onCoreEvent = onCoreEvent;
        this.remoteTargets = new Map();
        this.close = this.close.bind(this);
        session.once('closing', this.close);
    }
    close() {
        this.session.off('closing', this.close);
        // release the session; nothing reads it after close
        this.session = null;
        for (const target of this.remoteTargets.values()) {
            target.close();
        }
        this.remoteTargets.clear();
    }
    /**
     * Returns undefined when meta names a frame that is gone (closed tab or frame).
     */
    getEventTarget(meta) {
        const session = this.session;
        let target = session;
        const tab = meta.tabId !== undefined ? session.getTab(meta.tabId) : undefined;
        if (meta.tabId !== undefined && (!tab || tab.isClosing))
            return undefined;
        if (tab)
            target = tab;
        if (meta.frameId) {
            const frame = tab?.getFrameEnvironment(meta.frameId);
            if (!frame)
                return undefined;
            target = frame;
        }
        if (!this.remoteTargets.has(target)) {
            this.remoteTargets.set(target, new RemoteEventTarget_1.default(this.session, target, meta, this.onCoreEvent));
        }
        return this.remoteTargets.get(target);
    }
}
exports.default = RemoteEvents;
//# sourceMappingURL=RemoteEvents.js.map