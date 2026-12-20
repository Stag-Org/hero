"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, ReflectCached, ObjectCached }, }) {
    const { decoding, webRtcEncoding, webCodecs } = args;
    const promiseThen = Promise.prototype.then;
    const then = (promise, onFulfilled) => ReflectCached.apply(promiseThen, promise, [onFulfilled]);
    function codecFamily(codec) {
        if (typeof codec !== 'string')
            return undefined;
        const value = codec.trim().replace(/^"|"$/g, '').toLowerCase();
        if (/^(avc1|avc3)(\.|$)/.test(value) || value === 'h264')
            return 'h264';
        if (/^(hvc1|hev1)(\.|$)/.test(value) || value === 'h265' || value === 'hevc')
            return 'hevc';
        if (/^vp0?8(\.|$)/.test(value))
            return 'vp8';
        if (/^vp0?9(\.|$)/.test(value))
            return 'vp9';
        if (/^av0?1(\.|$)/.test(value))
            return 'av1';
        if (/^mp4a\.40(\.|$)/.test(value) || value === 'aac')
            return 'aac';
        if (value === 'mp3' || value === 'mp4a.69' || value === 'mp4a.6b')
            return 'mp3';
        if (value === 'opus' || value === 'flac')
            return value;
        return undefined;
    }
    function contentTypeFamily(contentType) {
        if (typeof contentType !== 'string')
            return undefined;
        const [mimeType, ...params] = contentType.split(';');
        const codecsParam = params.map(x => x.trim()).find(x => x.toLowerCase().startsWith('codecs='));
        if (codecsParam) {
            const codecs = codecsParam.slice('codecs='.length).replace(/"/g, '').split(',');
            return codecs.length === 1 ? codecFamily(codecs[0]) : undefined;
        }
        const subtype = mimeType.trim().toLowerCase().split('/')[1];
        if (subtype === 'mpeg')
            return 'mp3';
        return codecFamily(subtype);
    }
    function applyAnswers(info, config, answers) {
        if (!info || typeof info !== 'object' || !config || typeof config !== 'object')
            return info;
        if (config.keySystemConfiguration)
            return info;
        const parts = [config.video, config.audio].filter(Boolean);
        if (!parts.length)
            return info;
        const recorded = parts.map(part => answers[contentTypeFamily(part.contentType) ?? '']);
        if (recorded.some(x => !x))
            return info;
        const supported = recorded.every(x => x.supported);
        info.supported = supported;
        info.smooth = supported && recorded.every(x => x.smooth);
        info.powerEfficient = supported && recorded.every(x => x.powerEfficient);
        return info;
    }
    if (typeof MediaCapabilities !== 'undefined' && MediaCapabilities.prototype) {
        if (ObjectCached.keys(decoding).length) {
            replaceFunction(MediaCapabilities.prototype, 'decodingInfo', (target, thisArg, argArray) => {
                const result = ReflectCached.apply(target, thisArg, argArray);
                const config = argArray[0];
                if (!config || (config.type !== 'file' && config.type !== 'media-source'))
                    return result;
                return then(result, info => applyAnswers(info, config, decoding));
            });
        }
        if (ObjectCached.keys(webRtcEncoding).length) {
            replaceFunction(MediaCapabilities.prototype, 'encodingInfo', (target, thisArg, argArray) => {
                const result = ReflectCached.apply(target, thisArg, argArray);
                const config = argArray[0];
                if (!config || config.type !== 'webrtc')
                    return result;
                return then(result, info => applyAnswers(info, config, webRtcEncoding));
            });
        }
    }
    for (const [className, answers] of ObjectCached.entries(webCodecs)) {
        const WebCodec = self[className];
        if (typeof WebCodec !== 'function' || typeof WebCodec.isConfigSupported !== 'function')
            continue;
        replaceFunction(WebCodec, 'isConfigSupported', (target, thisArg, argArray) => {
            const result = ReflectCached.apply(target, thisArg, argArray);
            const config = argArray[0];
            const family = codecFamily(config?.codec);
            if (!family)
                return result;
            const key = className === 'VideoEncoder' && config.hardwareAcceleration === 'prefer-hardware'
                ? `${family}-hardware`
                : family;
            const supported = answers[key];
            if (typeof supported !== 'boolean')
                return result;
            return then(result, support => {
                if (support && typeof support === 'object')
                    support.supported = supported;
                return support;
            });
        });
    }
}
