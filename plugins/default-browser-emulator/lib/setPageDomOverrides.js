"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = setPageDomOverrides;
async function setPageDomOverrides(domOverrides, data, 
// a frame's page, which is set for every frame Hero tracks
pageOrFrame, devtoolsSession) {
    if (!pageOrFrame || !domOverrides.hasScripts('page'))
        return;
    const script = domOverrides.build('page');
    const callbacks = {};
    for (const { name, fn } of script.callbacks) {
        callbacks[name] = fn;
    }
    // overrides happen in main frame. Callbacks from the main world travel over the console, which a page can watch
    // (#41), so the channel is only set up when an override actually registers one.
    const hasCallbacks = Object.keys(callbacks).length > 0;
    await pageOrFrame.addNewDocumentScript(script.script, false, hasCallbacks ? callbacks : undefined, devtoolsSession);
}
//# sourceMappingURL=setPageDomOverrides.js.map