"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_vm_1 = require("node:vm");
const node_util_1 = require("node:util");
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
    async executeJs(sendToCore, ...fnAndArgs) {
        let options = {};
        if (fnAndArgs[0] && typeof fnAndArgs[0] === 'object') {
            options = fnAndArgs.shift();
        }
        const [fn, ...args] = fnAndArgs;
        if (typeof fn === 'string' && args.length) {
            throw new TypeError('Only function callbacks accept executeJs arguments');
        }
        let fnName = '';
        let fnSerialized = fn;
        if (typeof fn !== 'string') {
            const json = JSON.stringify(args);
            if (args.length && !(0, node_util_1.isDeepStrictEqual)(JSON.parse(json), args)) {
                throw new TypeError('executeJs arguments must round-trip through JSON without changing value');
            }
            fnName = fn.name;
            let source = Function.prototype.toString.call(fn);
            // Concise methods are not standalone expressions. Check syntax without
            // running the callback or rewriting normal functions and arrow functions.
            try {
                new node_vm_1.Script('(' + source + ')');
            }
            catch {
                const method = /^(async\s+)?(\*\s*)?([\w$]+)\s*\(/.exec(source);
                if (!method)
                    throw new TypeError('Unsupported executeJs callback');
                source =
                    (method[1] ?? '') +
                        'function' +
                        (method[2] ?? '') +
                        ' ' +
                        source.slice((method[1]?.length ?? 0) + (method[2]?.length ?? 0));
                new node_vm_1.Script('(' + source + ')');
            }
            fnSerialized = `(${source})(${json.slice(1, -1)});`;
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