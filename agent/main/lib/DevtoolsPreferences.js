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
Object.defineProperty(exports, "__esModule", { value: true });
const utils_1 = require("@stag-org/commons/lib/utils");
const fileUtils_1 = require("@stag-org/commons/lib/fileUtils");
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const devtoolsPreferencesCallback = '_DevtoolsPreferencesCallback';
class DevtoolsPreferences {
    constructor(browserEngine) {
        (0, utils_1.bindFunctions)(this);
        let browserDir = browserEngine.executablePath.split(browserEngine.fullVersion)[0];
        if (Fs.lstatSync(browserDir).isFile()) {
            browserDir = Path.dirname(browserDir);
        }
        this.preferencesPath = Path.join(browserDir, `devtoolsPreferences.json`);
    }
    installOnConnect(session) {
        session.on('Runtime.bindingCalled', event => this.onPreferenceAction(session, event));
        return Promise.all([
            session.send('Runtime.enable'),
            session.send('Runtime.addBinding', { name: devtoolsPreferencesCallback }),
            session.send('Page.enable'),
            session.send('Page.addScriptToEvaluateOnNewDocument', {
                source: `(function devtoolsPreferencesInterceptor() {
    const toIntercept = ['getPreferences', 'setPreference', 'removePreference', 'clearPreferences'].map(x => {
      return JSON.stringify({ method: x }).replace('{','').replace('}','').trim();
    });

    let inspector;
    Object.defineProperty(window, 'InspectorFrontendHost', {
      configurable: true,
      enumerable: true,
      get() { return inspector; },
      set(v) {
         inspector = v;
         // devtoolsHost is initiated when Inspector is created
         window.DevToolsHost.sendMessageToEmbedder = new Proxy(window.DevToolsHost.sendMessageToEmbedder, {
          apply(target, thisArg, args) {
            const json = args[0];
            for (const method of toIntercept) {
              if (json.includes(toIntercept)) {
                return window.${devtoolsPreferencesCallback}(json);
              }
            }
            return Reflect.apply(...arguments);
          }
         });
      },
    });
})()`,
            }),
            session.send('Runtime.runIfWaitingForDebugger'),
        ])
            .then(() => undefined)
            .catch(() => undefined);
    }
    async onPreferenceAction(session, event) {
        if (event.name !== devtoolsPreferencesCallback)
            return;
        const { id, method, params } = JSON.parse(event.payload);
        await this.load();
        let result;
        if (method === 'getPreferences') {
            result = this.cachedPreferences;
        }
        else {
            if (method === 'setPreference') {
                this.cachedPreferences[params[0]] = params[1];
            }
            else if (method === 'removePreference') {
                delete this.cachedPreferences[params[0]];
            }
            else if (method === 'clearPreferences') {
                this.cachedPreferences = {};
            }
            await this.save();
        }
        await session
            .send('Runtime.evaluate', {
            // built-in devtools function/api
            expression: `window.DevToolsAPI.embedderMessageAck(${id}, ${JSON.stringify(result)})`,
            contextId: event.executionContextId,
        })
            .catch(() => null);
    }
    async save() {
        await Fs.promises.writeFile(this.preferencesPath, JSON.stringify(this.cachedPreferences, null, 2), 'utf8');
    }
    async load() {
        if (this.cachedPreferences === undefined) {
            try {
                this.cachedPreferences = await (0, fileUtils_1.readFileAsJson)(this.preferencesPath);
            }
            catch {
                this.cachedPreferences = {};
            }
        }
    }
}
exports.default = DevtoolsPreferences;
//# sourceMappingURL=DevtoolsPreferences.js.map