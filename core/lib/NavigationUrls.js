"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertNavigationAllowed = assertNavigationAllowed;
const index_1 = __importDefault(require("../index"));
const webProtocols = new Set(['http:', 'https:', 'data:']);
/**
 * Throws unless a client may open the url in a tab: an http, https, data or about:blank url, or any url when the
 * operator sets HeroCore.allowAnyNavigationScheme (or ULX_ALLOW_ANY_NAVIGATION_SCHEME).
 */
function assertNavigationAllowed(url) {
    if (index_1.default.allowAnyNavigationScheme)
        return;
    let parsed;
    try {
        parsed = new URL(url);
    }
    catch {
        throw new Error('Cannot navigate to an invalid URL');
    }
    if (webProtocols.has(parsed.protocol))
        return;
    if (parsed.protocol === 'about:' && parsed.pathname === 'blank')
        return;
    throw new Error(`A tab opens only http, https, data and about:blank urls (not ${parsed.protocol}). An operator can allow other urls with HeroCore.allowAnyNavigationScheme = true or ULX_ALLOW_ANY_NAVIGATION_SCHEME=true.`);
}
//# sourceMappingURL=NavigationUrls.js.map