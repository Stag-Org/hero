"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createBrowserId = createBrowserId;
exports.createBrowserIdFromUserAgentString = createBrowserIdFromUserAgentString;
exports.browserIdFromCapability = browserIdFromCapability;
const extractUserAgentMeta_1 = __importDefault(require("./extractUserAgentMeta"));
function createBrowserId(browser) {
    const name = browser.name.toLowerCase().replace(/\s/g, '-');
    const minorVersion = name === 'edge' ? '0' : browser.version.minor;
    return `${name}-${browser.version.major}-${minorVersion}`;
}
function createBrowserIdFromUserAgentString(userAgentString) {
    const { name, version } = (0, extractUserAgentMeta_1.default)(userAgentString);
    return createBrowserId({ name, version });
}
function browserIdFromCapability(browser, release) {
    const [major, minor = '0'] = release.split('.');
    return createBrowserId({ name: browser, version: { major, minor } });
}
//# sourceMappingURL=BrowserUtils.js.map