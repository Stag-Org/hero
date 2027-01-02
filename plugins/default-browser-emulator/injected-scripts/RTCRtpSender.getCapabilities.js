"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, ReflectCached, ObjectCached }, }) {
    const { audioCodecs, videoCodecs } = args;
    const copy = (codecs) => codecs.map(codec => ({ ...codec }));
    const isArray = Array.isArray;
    const codecKey = (codec) => `${codec?.mimeType}|${codec?.clockRate}|${codec?.channels ?? ''}|${codec?.sdpFmtpLine ?? ''}`.toLowerCase();
    if (typeof RTCRtpTransceiver !== 'undefined' &&
        typeof RTCRtpTransceiver.prototype.setCodecPreferences === 'function' &&
        typeof RTCRtpSender !== 'undefined' &&
        typeof RTCRtpSender.getCapabilities === 'function') {
        const getHostCapabilities = RTCRtpSender.getCapabilities;
        const isMissingOnHost = ObjectCached.create(null);
        let hasComparedHost = false;
        const compareHost = () => {
            if (hasComparedHost)
                return;
            hasComparedHost = true;
            for (const codec of [...(audioCodecs ?? []), ...(videoCodecs ?? [])]) {
                isMissingOnHost[codecKey(codec)] = true;
            }
            for (const kind of ['audio', 'video']) {
                const host = ReflectCached.apply(getHostCapabilities, RTCRtpSender, [kind]);
                for (const codec of host?.codecs ?? [])
                    isMissingOnHost[codecKey(codec)] = false;
            }
        };
        replaceFunction(RTCRtpTransceiver.prototype, 'setCodecPreferences', (target, thisArg, argArray) => {
            try {
                return ReflectCached.apply(target, thisArg, argArray);
            }
            catch (error) {
                const codecs = argArray[0];
                if (!isArray(codecs))
                    throw error;
                compareHost();
                const supported = [];
                let hasMediaCodec = false;
                for (const codec of codecs) {
                    if (isMissingOnHost[codecKey(codec)])
                        continue;
                    supported[supported.length] = codec;
                    if (!/\/(rtx|red|ulpfec|flexfec-03|cn)$/i.test(codec?.mimeType))
                        hasMediaCodec = true;
                }
                if (supported.length === codecs.length)
                    throw error;
                return ReflectCached.apply(target, thisArg, [hasMediaCodec ? supported : []]);
            }
        });
    }
    if (typeof RTCRtpSender !== 'undefined' && typeof RTCRtpSender.getCapabilities === 'function') {
        replaceFunction(RTCRtpSender, 'getCapabilities', (target, thisArg, argArray) => {
            const capabilities = ReflectCached.apply(target, thisArg, argArray);
            if (!capabilities || typeof capabilities !== 'object')
                return capabilities;
            const kind = argArray[0];
            if (kind === 'audio' && audioCodecs?.length)
                capabilities.codecs = copy(audioCodecs);
            if (kind === 'video' && videoCodecs?.length) {
                const isH265 = (codec) => /^video\/h265$/i.test(codec?.mimeType);
                const hostHasH265 = [...capabilities.codecs].some(isH265);
                capabilities.codecs = copy(hostHasH265 ? videoCodecs : videoCodecs.filter(codec => !isH265(codec)));
            }
            return capabilities;
        });
    }
}
