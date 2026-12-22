"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const BaseExtractor_1 = require("./BaseExtractor");
/**
 * Chrome's new headless mode (the only one since Chrome 132) has the same objects as headed Chrome. Diffing Chrome 158
 * headed against headless on macOS (profiled-doms/local/mac-os-26--chrome-158-0--*) found only changed values: the
 * "HeadlessChrome" user agent, an 800x600 screen and window, the pixel ratio, and MIDI and clipboard permissions. Hero
 * sets those through its emulation, so no path is a headless marker any more. HTMLLinkElement.prototype.import (HTML
 * imports, removed in Chrome 73) was the last one.
 */
class HeadlessIndicatorExtractor extends BaseExtractor_1.default {
}
HeadlessIndicatorExtractor.definitePatterns = [];
HeadlessIndicatorExtractor.extraAddPatterns = [];
HeadlessIndicatorExtractor.extraChangePatterns = [];
HeadlessIndicatorExtractor.ignoredExtraPatterns = [];
HeadlessIndicatorExtractor.regexps = [];
exports.default = HeadlessIndicatorExtractor;
//# sourceMappingURL=HeadlessIndicatorExtractor.js.map