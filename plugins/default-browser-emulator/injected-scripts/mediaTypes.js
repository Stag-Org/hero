"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, ReflectCached, ObjectCached }, }) {
    const { playable, recordable } = args;
    function codecFamily(codec) {
        const value = codec.toLowerCase();
        if (/^(avc1|avc3)(\.|$)/.test(value))
            return 'h264';
        if (/^(hvc1|hev1)(\.|$)/.test(value))
            return 'hevc';
        if (/^(dvhe|dvh1)(\.|$)/.test(value))
            return 'dolby-vision';
        if (/^vp0?8(\.|$)/.test(value))
            return 'vp8';
        if (/^vp0?9(\.|$)/.test(value))
            return 'vp9';
        if (/^mp4a\.40(\.|$)/.test(value))
            return 'aac';
        if (/^(mp3|mp4a\.69|mp4a\.6b)$/.test(value))
            return 'mp3';
        if (/^(ac-3|mp4a\.a5)$/.test(value))
            return 'ac3';
        if (/^(ec-3|mp4a\.a6)$/.test(value))
            return 'eac3';
        if (/^(mhm1|mha1)(\.|$)/.test(value))
            return 'mpegh';
        if (/^(opus|vorbis|pcm|theora)$/.test(value))
            return value;
        return undefined;
    }
    function parse(type) {
        const [mimeType, ...params] = type.split(';');
        const container = mimeType.trim().toLowerCase();
        if (!container)
            return undefined;
        let codecs = [];
        for (const param of params) {
            const equals = param.indexOf('=');
            if (equals === -1 || param.slice(0, equals).trim().toLowerCase() !== 'codecs')
                return undefined;
            codecs = param
                .slice(equals + 1)
                .trim()
                .replace(/^"|"$/g, '')
                .split(',')
                .map(codec => codec.trim())
                .filter(Boolean);
        }
        const key = codecs.length ? `${container};codecs=${codecs.join(',')}` : container;
        const families = codecs.map(codecFamily);
        return {
            container,
            key,
            families: families.every(Boolean) ? families : undefined,
            hasHevc: families.includes('hevc'),
        };
    }
    function answerer(recorded) {
        const byKey = ObjectCached.create(null);
        const containers = ObjectCached.create(null);
        const byFamily = ObjectCached.create(null);
        for (const [type, answer] of ObjectCached.entries(recorded)) {
            const mediaType = parse(type);
            if (!mediaType)
                continue;
            byKey[mediaType.key] = answer;
            containers[mediaType.container] = true;
            if (mediaType.families?.length !== 1)
                continue;
            const familyKey = `${mediaType.container}|${mediaType.families[0]}`;
            if (!byFamily[familyKey] || byFamily[familyKey].answer < answer) {
                byFamily[familyKey] = { answer, type };
            }
        }
        return (type, chromeAnswer, askChrome) => {
            const mediaType = parse(type);
            if (!mediaType || !containers[mediaType.container])
                return chromeAnswer;
            if (mediaType.hasHevc && chromeAnswer === 0)
                return 0;
            if (mediaType.key in byKey)
                return byKey[mediaType.key];
            if (!mediaType.families?.length)
                return chromeAnswer;
            const answers = mediaType.families.map(family => byFamily[`${mediaType.container}|${family}`]);
            if (answers.some(x => !x))
                return 0;
            const machineAnswer = Math.min(...answers.map(x => x.answer));
            if (chromeAnswer > 0)
                return Math.min(chromeAnswer, machineAnswer);
            if (answers.every(x => askChrome(x.type) > 0))
                return 0;
            return machineAnswer;
        };
    }
    const playAnswers = ['', 'maybe', 'probably'];
    if (typeof HTMLMediaElement !== 'undefined' && ObjectCached.keys(playable).length) {
        const recorded = {};
        for (const [type, answer] of ObjectCached.entries(playable)) {
            recorded[type] = playAnswers.indexOf(answer);
        }
        const answer = answerer(recorded);
        replaceFunction(HTMLMediaElement.prototype, 'canPlayType', (target, thisArg, argArray) => {
            const result = ReflectCached.apply(target, thisArg, argArray);
            const type = argArray[0];
            if (typeof type !== 'string' || typeof result !== 'string')
                return result;
            const askChrome = (other) => playAnswers.indexOf(ReflectCached.apply(target, thisArg, [other]));
            return playAnswers[answer(type, playAnswers.indexOf(result), askChrome)];
        });
    }
    if (typeof MediaRecorder !== 'undefined' &&
        typeof MediaRecorder.isTypeSupported === 'function' &&
        recordable.length) {
        const recorded = {};
        for (const type of recordable)
            recorded[type] = 1;
        const answer = answerer(recorded);
        replaceFunction(MediaRecorder, 'isTypeSupported', (target, thisArg, argArray) => {
            const result = ReflectCached.apply(target, thisArg, argArray);
            const type = argArray[0];
            if (typeof type !== 'string' || !type || typeof result !== 'boolean')
                return result;
            const askChrome = (other) => ReflectCached.apply(target, thisArg, [other]) ? 1 : 0;
            return answer(type, result ? 1 : 0, askChrome) > 0;
        });
    }
}
