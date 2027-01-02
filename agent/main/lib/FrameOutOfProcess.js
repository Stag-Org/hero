"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const NetworkManager_1 = __importDefault(require("./NetworkManager"));
const DomStorageTracker_1 = __importDefault(require("./DomStorageTracker"));
class FrameOutOfProcess {
    get browserContext() {
        return this.page.browserContext;
    }
    constructor(page, frame) {
        this.devtoolsSession = frame.devtoolsSession;
        this.page = page;
        this.frame = frame;
        this.networkManager = new NetworkManager_1.default(this.devtoolsSession, frame.logger, page.browserContext.proxy, page.browserContext.secretKey);
        this.domStorageTracker = new DomStorageTracker_1.default(page, page.browserContext.domStorage, this.networkManager, page.logger, page.domStorageTracker.isEnabled, this.devtoolsSession);
    }
    async initialize() {
        this.domStorageTracker.addEventEmitter(this.page, ['dom-storage-updated']);
        this.devtoolsSession.once('disconnected', () => this.domStorageTracker.close());
        this.page.bindSessionEvents(this.devtoolsSession);
        const results = await Promise.all([
            this.networkManager.initializeFromParent(this.page.networkManager).catch(err => err),
            this.page.framesManager.initialize(this.devtoolsSession).catch(err => err),
            this.devtoolsSession
                .send('Page.setInterceptFileChooserDialog', { enabled: true })
                .catch(err => err),
            this.domStorageTracker.initialize().catch(err => err),
            this.devtoolsSession
                .send('Target.setAutoAttach', {
                autoAttach: true,
                waitForDebuggerOnStart: true,
                flatten: true,
            })
                .catch(err => err),
            this.browserContext.initializeOutOfProcessIframe(this).catch(err => err),
            this.devtoolsSession.send('Runtime.runIfWaitingForDebugger').catch(err => err),
        ]);
        for (const error of results) {
            if (error && error instanceof Error) {
                if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
                    continue;
                throw error;
            }
        }
    }
}
exports.default = FrameOutOfProcess;
//# sourceMappingURL=FrameOutOfProcess.js.map