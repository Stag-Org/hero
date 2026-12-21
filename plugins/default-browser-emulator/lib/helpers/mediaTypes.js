"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = mediaTypes;
/**
 * Turns the media types a real browser could play and record for DoubleAgent (browser-codecs audioSupport and
 * videoSupport) into the mediaTypes script's arguments (#282). Returns undefined when the data has none.
 */
function mediaTypes(codecs) {
    const supports = [codecs?.audioSupport, codecs?.videoSupport].filter(support => support && typeof support === 'object');
    if (!supports.length)
        return undefined;
    const args = { playable: {}, recordable: [] };
    const recordable = new Set();
    // the same type asked of an audio and a video element gets the same answer: one list for both
    for (const support of supports) {
        for (const type of strings(support.maybePlays))
            args.playable[type] ??= 'maybe';
        for (const type of strings(support.probablyPlays))
            args.playable[type] = 'probably';
        for (const type of strings(support.recordingFormats))
            recordable.add(type);
    }
    args.recordable = [...recordable];
    if (!Object.keys(args.playable).length && !args.recordable.length)
        return undefined;
    return args;
}
function strings(value) {
    return Array.isArray(value) ? value.filter(x => typeof x === 'string') : [];
}
//# sourceMappingURL=mediaTypes.js.map