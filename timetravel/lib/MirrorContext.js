"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const hero_core_1 = require("@stag-org/hero-core");
const CorePlugins_1 = __importDefault(require("@stag-org/hero-core/lib/CorePlugins"));
const { log } = (0, Logger_1.default)(module);
class MirrorContext {
    static async createFromSessionDb(sessionId, core, headed = true, sessionDbDirectory) {
        const options = await hero_core_1.Session.restoreOptionsFromSessionRecord({ sessionDbDirectory }, sessionId, core);
        delete options.resumeSessionId;
        delete options.resumeSessionStartLocation;
        options.showChromeInteractions = headed;
        options.showChrome = headed;
        const logger = log.createChild(module, { sessionId });
        const agent = core.pool.createAgent({
            options,
            logger,
            deviceProfile: options?.userProfile?.deviceProfile,
            // Let the pool assign an independent agent ID even for a live recording.
        });
        const _ = new CorePlugins_1.default(agent, {
            getSessionSummary() {
                return {
                    id: sessionId,
                    options,
                };
            },
        }, core.corePluginsById);
        return await agent.open();
    }
}
exports.default = MirrorContext;
//# sourceMappingURL=MirrorContext.js.map