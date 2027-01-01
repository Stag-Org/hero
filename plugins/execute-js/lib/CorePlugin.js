"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const CorePlugin_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/CorePlugin"));
const IJsWorld_1 = require("@stag-org/hero-interfaces/IJsWorld");
const { name: pluginId } = require('../package.json');
class ExecuteJsCorePlugin extends CorePlugin_1.default {
    async onClientCommand({ frame, page }, args) {
        const { fnName, fnSerialized } = args;
        const world = args.world ?? this.sessionSummary.options?.defaultJsWorld ?? 'isolated';
        frame ??= page.mainFrame;
        let result;
        try {
            result = await frame.evaluate(fnSerialized, {
                isolateFromWebPageEnvironment: world !== 'main',
                includeCommandLineAPI: true,
            });
        }
        catch (thrown) {
            const error = thrown;
            if (error && world !== 'main' && /ReferenceError/.test(`${error.message}\n${error.stack}`)) {
                error.message = `${error.message} (${IJsWorld_1.mainWorldHint})`;
            }
            throw thrown;
        }
        if (result?.error) {
            this.logger.error(fnName, { error: result.error });
            throw new Error(result.error);
        }
        else {
            return result;
        }
    }
}
ExecuteJsCorePlugin.id = pluginId;
exports.default = ExecuteJsCorePlugin;
//# sourceMappingURL=CorePlugin.js.map