"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.shadowRootsScript = exports.injectedScript = void 0;
const fs = require("fs");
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