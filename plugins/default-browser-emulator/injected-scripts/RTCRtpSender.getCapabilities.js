"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, ReflectCached } }) {
    const { audioCodecs, videoCodecs } = args;
    const copy = (codecs) => codecs.map(codec => ({ ...codec }));
    if (typeof RTCRtpSender !== 'undefined' && typeof RTCRtpSender.getCapabilities === 'function') {
        replaceFunction(RTCRtpSender, 'getCapabilities', (target, thisArg, argArray) => {
            const capabilities = ReflectCached.apply(target, thisArg, argArray);
            if (!capabilities || typeof capabilities !== 'object')
                return capabilities;
            const kind = argArray[0];
            if (kind === 'audio' && audioCodecs?.length)
                capabilities.codecs = copy(audioCodecs);
            if (kind === 'video' && videoCodecs?.length)
                capabilities.codecs = copy(videoCodecs);
            return capabilities;
        });
    }
}
