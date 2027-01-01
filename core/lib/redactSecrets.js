"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.redactedPassword = void 0;
exports.redactUrlPassword = redactUrlPassword;
exports.redactSessionOptions = redactSessionOptions;
exports.isRedactedUrl = isRedactedUrl;
exports.redactedPassword = 'redacted';
/**
 * Removes the password from a url (eg, an upstream proxy url with credentials) so it can be logged or stored.
 */
function redactUrlPassword(url) {
    if (typeof url !== 'string' || !url.includes('@'))
        return url;
    try {
        const parsed = new URL(url);
        if (!parsed.password)
            return url;
        parsed.password = exports.redactedPassword;
        return parsed.href.replace(/\/$/, url.endsWith('/') ? '/' : '');
    }
    catch {
        // not a parseable url: drop everything before the last @
        return `${exports.redactedPassword}@${url.split('@').pop()}`;
    }
}
/**
 * Copies session options with secrets redacted, for logs and stored session records.
 */
function redactSessionOptions(options) {
    if (!options?.upstreamProxyUrl)
        return options;
    return { ...options, upstreamProxyUrl: redactUrlPassword(options.upstreamProxyUrl) };
}
function isRedactedUrl(url) {
    if (typeof url !== 'string')
        return false;
    try {
        return new URL(url).password === exports.redactedPassword;
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=redactSecrets.js.map