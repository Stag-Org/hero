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
    const videoPart = (contentType, width = 1920, height = 1080) => ({
        video: { contentType, width, height, bitrate: 2_000_000, framerate: 30 },
    });
    const audioPart = (contentType) => ({
        audio: { contentType, channels: '2', bitrate: 128_000, samplerate: 48_000 },
    });
    const decodingReferences = {
        h264: videoPart('video/mp4; codecs="avc1.640028"'),
        hevc: videoPart('video/mp4; codecs="hvc1.1.6.L120.90"'),
        vp8: videoPart('video/webm; codecs="vp8"'),
        vp9: videoPart('video/webm; codecs="vp09.00.40.08"'),
        av1: videoPart('video/mp4; codecs="av01.0.08M.08"'),
        aac: audioPart('audio/mp4; codecs="mp4a.40.2"'),
        opus: audioPart('audio/webm; codecs="opus"'),
        flac: audioPart('audio/flac'),
        mp3: audioPart('audio/mpeg'),
    };
    const codecReferences = {
        h264: 'avc1.640028',
        hevc: 'hvc1.1.6.L120.90',
        vp8: 'vp8',
        vp9: 'vp09.00.40.08',
        av1: 'av01.0.08M.08',
        aac: 'mp4a.40.2',
        opus: 'opus',
        flac: 'flac',
        mp3: 'mp3',
    };
    async function isSupported(ask, config) {
        try {
            return (await ask(config)).supported === true;
        }
        catch {
            return false;
        }
    }
    async function isBadConfig(ask, config) {
        let lacksCodec = false;
        for (const kind of ['video', 'audio']) {
            const part = config[kind];
            if (!part)
                continue;
            const family = contentTypeFamily(part.contentType) ?? '';
            const reference = config.type === 'webrtc'
                ? { type: 'webrtc', ...videoPart(`video/${family}`, 1280, 720) }
                : { type: 'file', ...decodingReferences[family] };
            if (!(await isSupported(ask, reference)))
                lacksCodec = true;
            else if (!(await isSupported(ask, { type: config.type, [kind]: part })))
                return true;
        }
        return !lacksCodec;
    }
    async function applyAnswers(info, config, answers, ask) {
        if (!info || typeof info !== 'object' || !config || typeof config !== 'object')
            return info;
        if (config.keySystemConfiguration)
            return info;
        const parts = [config.video, config.audio].filter(Boolean);
        if (!parts.length)
            return info;
        const families = parts.map(part => contentTypeFamily(part.contentType) ?? '');
        const recorded = families.map(family => answers[family]);
        if (recorded.some(x => !x))
            return info;
        if (!info.supported && families.includes('hevc'))
            return info;
        const supported = recorded.every(x => x.supported);
        if (supported && !info.supported && (await isBadConfig(ask, config)))
            return info;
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
                return then(result, info => applyAnswers(info, config, decoding, other => ReflectCached.apply(target, thisArg, [other])));
            });
        }
        if (ObjectCached.keys(webRtcEncoding).length) {
            replaceFunction(MediaCapabilities.prototype, 'encodingInfo', (target, thisArg, argArray) => {
                const result = ReflectCached.apply(target, thisArg, argArray);
                const config = argArray[0];
                if (!config || config.type !== 'webrtc')
                    return result;
                return then(result, info => applyAnswers(info, config, webRtcEncoding, other => ReflectCached.apply(target, thisArg, [other])));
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
            return then(result, async (support) => {
                if (!support || typeof support !== 'object')
                    return support;
                if (!support.supported && family === 'hevc')
                    return support;
                if (supported && !support.supported) {
                    const ask = (other) => ReflectCached.apply(target, thisArg, [other]);
                    const isVideo = className.startsWith('Video');
                    const codec = codecReferences[family];
                    const reference = isVideo
                        ? { codec, width: 1920, height: 1080, codedWidth: 1920, codedHeight: 1080 }
                        : { codec, sampleRate: 48_000, numberOfChannels: 2 };
                    const softwareConfig = isVideo
                        ? ObjectCached.create(config, {
                            hardwareAcceleration: { value: 'no-preference', enumerable: true },
                        })
                        : config;
                    if ((await isSupported(ask, reference)) && !(await isSupported(ask, softwareConfig))) {
                        return support;
                    }
                }
                support.supported = supported;
                return support;
            });
        });
    }
}
