"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isChallengeDocument = isChallengeDocument;
const challengeSignals_1 = __importDefault(require("./challengeSignals"));
/**
 * Cloudflare's interstitial ("Just a moment...", Managed Challenge) and its Turnstile widget.
 */
class CloudflareChallengeDetector {
    constructor(signals = challengeSignals_1.default.cloudflare) {
        this.signals = signals;
        this.id = 'cloudflare';
    }
    detect(input) {
        if (isChallengeDocument(input.document, this.signals)) {
            return { vendor: this.id, kind: 'interstitial' };
        }
        const widgetFrame = input.frames.find(frame => this.signals.widgetFrameUrls.some(pattern => pattern.test(frame.url)));
        if (widgetFrame) {
            return { vendor: this.id, kind: 'widget', frameId: widgetFrame.frameId };
        }
        return null;
    }
}
exports.default = CloudflareChallengeDetector;
function isChallengeDocument(document, signals) {
    if (!document)
        return false;
    for (const [name, value] of Object.entries(document.headers ?? {})) {
        const lowerName = name.toLowerCase();
        const values = (Array.isArray(value) ? value : [value]).map(x => String(x).toLowerCase());
        for (const signal of signals.documentHeaders) {
            if (signal.name === lowerName && values.some(x => signal.values.includes(x)))
                return true;
        }
    }
    if (signals.bodyStatusCodes.includes(document.statusCode) && document.body) {
        return signals.bodyMarkers.some(marker => document.body.includes(marker));
    }
    return false;
}
//# sourceMappingURL=CloudflareChallengeDetector.js.map