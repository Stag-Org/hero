"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.scoreAgainst = scoreAgainst;
exports.clone = clone;
const Path = require("path");
/**
 * Probes from the reference profiles, then the flags for one tested profile (as DoubleAgent scores a browser).
 */
function scoreAgainst(PluginClass, pluginId, references, tested) {
    const plugin = new PluginClass(Path.resolve(__dirname, '../plugins', pluginId));
    plugin.initialize(references.map(clone));
    return plugin.runIndividual(clone(tested));
}
// the check generators change the profiles they read (eg the DOM endpoint extraction)
function clone(value) {
    return JSON.parse(JSON.stringify(value));
}
//# sourceMappingURL=testPlugins.js.map