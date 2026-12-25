"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const ClientPlugin_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/ClientPlugin"));
const { name: pluginId } = require('../package.json');
class ExecuteJsClientPlugin extends ClientPlugin_1.default {
    onHero(hero, sendToCore) {
        hero.executeJs = this.executeJs.bind(this, sendToCore);
    }
    onTab(hero, tab, sendToCore) {
        tab.executeJs = this.executeJs.bind(this, sendToCore);
    }
    onFrameEnvironment(hero, frameEnvironment, sendToCore) {
        frameEnvironment.executeJs = this.executeJs.bind(this, sendToCore);
    }
    // PRIVATE
    // called as executeJs(fn, ...args) or executeJs(options, fn, ...args)
    executeJs(sendToCore, ...fnAndArgs) {
        let options = {};
        if (fnAndArgs[0] && typeof fnAndArgs[0] === 'object') {
            options = fnAndArgs.shift();
        }
        const [fn, ...args] = fnAndArgs;
        let fnName = '';
        let fnSerialized = fn;
        if (typeof fn !== 'string') {
            fnName = fn.name;
            fnSerialized = `(${fn.toString()})(${JSON.stringify(args).slice(1, -1)});`;
        }
        return sendToCore(pluginId, {
            fnName,
            fnSerialized,
            args,
            world: options.world,
        });
    }
}
ExecuteJsClientPlugin.id = pluginId;
ExecuteJsClientPlugin.coreDependencyIds = [pluginId];
exports.default = ExecuteJsClientPlugin;
//# sourceMappingURL=ClientPlugin.js.map