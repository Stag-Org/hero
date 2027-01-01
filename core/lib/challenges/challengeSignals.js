"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const challengeSignals = {
    cloudflare: {
        documentHeaders: [{ name: 'cf-mitigated', values: ['challenge'] }],
        bodyStatusCodes: [403, 429, 503],
        bodyMarkers: ['/cdn-cgi/challenge-platform/', 'window._cf_chl_opt', 'cf-browser-verification'],
        widgetFrameUrls: [/^https:\/\/challenges\.cloudflare\.com\/cdn-cgi\/challenge-platform\//],
        widgetResponseSelectors: [
            'input[name="cf-turnstile-response"]',
            'input[name="cf_challenge_response"]',
        ],
    },
};
exports.default = challengeSignals;
//# sourceMappingURL=challengeSignals.js.map