"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = mediaAnswers;
/**
 * Turns the media answers a real browser gave DoubleAgent (browser-codecs: "supported=true;smooth=true;
 * powerEfficient=false" by test name, "true"/"false" for WebCodecs) into the mediaCapabilities script's arguments, by
 * codec family. Returns undefined when the data has none (emulator data built before #269).
 */
function mediaAnswers(codecs) {
    const { mediaCapabilities, webCodecs } = codecs ?? {};
    if (!mediaCapabilities && !webCodecs)
        return undefined;
    const args = { decoding: {}, webRtcEncoding: {}, webCodecs: {} };
    if (mediaCapabilities && typeof mediaCapabilities === 'object') {
        for (const [name, value] of Object.entries(mediaCapabilities.decoding ?? {})) {
            const answer = parseAnswer(value);
            // "h264-1080p" -> h264
            if (answer)
                args.decoding[name.replace(/-\d+p$/, '')] = answer;
        }
        for (const [name, value] of Object.entries(mediaCapabilities.encoding ?? {})) {
            const answer = parseAnswer(value);
            // "webrtc-h264" -> h264
            if (answer && name.startsWith('webrtc-'))
                args.webRtcEncoding[name.slice('webrtc-'.length)] = answer;
        }
    }
    if (webCodecs && typeof webCodecs === 'object') {
        for (const [className, answers] of Object.entries(webCodecs)) {
            if (!answers || typeof answers !== 'object')
                continue;
            for (const [family, value] of Object.entries(answers)) {
                // anything else is an error the page saw ("not available", "error: ..."): leave Chrome's answer
                if (value !== 'true' && value !== 'false')
                    continue;
                args.webCodecs[className] ??= {};
                args.webCodecs[className][family] = value === 'true';
            }
        }
    }
    return args;
}
function parseAnswer(value) {
    if (typeof value !== 'string')
        return undefined;
    const fields = {};
    for (const part of value.split(';')) {
        const [key, flag] = part.split('=');
        fields[key] = flag;
    }
    const names = ['supported', 'smooth', 'powerEfficient'];
    if (!names.every(name => fields[name] === 'true' || fields[name] === 'false'))
        return undefined;
    return {
        supported: fields.supported === 'true',
        smooth: fields.smooth === 'true',
        powerEfficient: fields.powerEfficient === 'true',
    };
}
//# sourceMappingURL=mediaAnswers.js.map