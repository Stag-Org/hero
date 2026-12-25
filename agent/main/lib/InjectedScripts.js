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
exports.shadowRootsScript = exports.injectedScript = void 0;
const fs = __importStar(require("fs"));
const TypeSerializer_1 = require("@stag-org/commons/lib/TypeSerializer");
const pageScripts = {
    NodeTracker: fs.readFileSync(`${__dirname}/../injected-scripts/NodeTracker.js`, 'utf8'),
    jsPath: fs.readFileSync(`${__dirname}/../injected-scripts/jsPath.js`, 'utf8'),
    MouseEvents: fs.readFileSync(`${__dirname}/../injected-scripts/MouseEvents.js`, 'utf8'),
    PaintEvents: fs.readFileSync(`${__dirname}/../injected-scripts/PaintEvents.js`, 'utf8'),
    ShadowRoots: fs.readFileSync(`${__dirname}/../injected-scripts/ShadowRoots.js`, 'utf8'),
};
const pageEventsCallbackName = 'onPaintEvent';
exports.injectedScript = `(function ulxInjectedScripts(callbackName) {
const exports = {}; // workaround for ts adding an exports variable
${TypeSerializer_1.stringifiedTypeSerializerClass};

${pageScripts.NodeTracker};
${pageScripts.jsPath};
${pageScripts.MouseEvents};
${pageScripts.PaintEvents};

window.TypeSerializer = TypeSerializer;
window.ULX = {
  JsPath,
  MouseEvents
};
})('${pageEventsCallbackName}');`.replaceAll(/# sourceMappingURL=.*\.js\.map/g, '');
// Always in the isolated world: it replaces that world's shadowRoot getter, which the page must never see (#40)
exports.shadowRootsScript = `(function ulxShadowRoots() {
const exports = {}; // workaround for ts adding an exports variable
${pageScripts.ShadowRoots};
window.ShadowRoots = ShadowRoots;
})();`.replaceAll(/# sourceMappingURL=.*\.js\.map/g, '');
class InjectedScripts {
    static install(framesManager, devtoolsSession, onPaintEvent) {
        return Promise.all([
            framesManager.addNewDocumentScript(exports.shadowRootsScript, true, undefined, devtoolsSession),
            framesManager.addNewDocumentScript(exports.injectedScript, framesManager.page.installJsPathIntoIsolatedContext, {
                [pageEventsCallbackName]: onPaintEvent,
            }, devtoolsSession),
        ]);
    }
}
InjectedScripts.JsPath = `ULX.JsPath`;
InjectedScripts.MouseEvents = `ULX.MouseEvents`;
exports.default = InjectedScripts;
//# sourceMappingURL=InjectedScripts.js.map