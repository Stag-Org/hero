"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const BaseExtractor_1 = require("./BaseExtractor");
/**
 * What changes when a page is driven over the DevTools protocol. On Chrome 158 (macOS, headed and headless,
 * profiled-doms/local/mac-os-26--chrome-158-0--*) DevTools adds and removes no objects; it changes only
 * navigator.webdriver, document.hasFocus(), history.length and the navigation type (the page is opened by a command,
 * not typed), and the clipboard permission. The objects the old lists named (createShadowRoot, registerElement,
 * getDestinationInsertionPoints: Shadow DOM and Custom Elements v0) left Chrome in version 80.
 * ChromeDriver still adds window.cdc_... (and BrowserStack drives Chrome with it), so that stays.
 */
class DevtoolsIndicatorExtractor extends BaseExtractor_1.default {
}
DevtoolsIndicatorExtractor.definitePatterns = [];
DevtoolsIndicatorExtractor.extraAddPatterns = ['window.cdc_adoQpoasnfa76pfcZLmcfl'];
DevtoolsIndicatorExtractor.extraChangePatterns = [
    'window.navigator.userActivation',
    'window.navigator.webdriver',
    'window.Document.prototype.hasFocus',
    'window.history.length',
    'window.navigation.activation.navigationType',
    'window.Clipboard.prototype.readText',
];
DevtoolsIndicatorExtractor.ignoredExtraPatterns = [];
DevtoolsIndicatorExtractor.regexps = [
    /window.navigator.userActivation.+/, // indicates user has done some activity
    /cdc_asdjflasutopfhvcZLmcfl_/,
    /window.cdc_adoQpoasnfa76pfcZLmcfl/,
    /window.navigator.webdriver.*/,
    /window.Navigator.prototype.webdriver/,
    /window.Document.prototype.hasFocus/,
    /window.history.length/,
    /window.navigation.activation.navigationType/,
    /window.Clipboard.prototype.readText/,
];
exports.default = DevtoolsIndicatorExtractor;
//# sourceMappingURL=DevtoolsIndicatorExtractor.js.map