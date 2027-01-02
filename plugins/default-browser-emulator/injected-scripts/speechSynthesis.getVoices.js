"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, ReflectCached, ObjectCached, replaceGetter, replaceSetter }, }) {
    if ('speechSynthesis' in self) {
        const { voices } = args;
        const voiceKeys = ['name', 'lang', 'default', 'voiceURI', 'localService'];
        const profileVoices = new WeakMap();
        let hasPatchedVoicePrototype = false;
        let hostVoices = [];
        const hostLoadMs = 250;
        let isWaitingForHost = false;
        let hasHostAnswered = false;
        const setTimeoutCached = setTimeout;
        const addEventListenerCached = EventTarget.prototype.addEventListener;
        const dispatchEventCached = EventTarget.prototype.dispatchEvent;
        const EventCached = Event;
        function waitForHost(readHostVoices) {
            if (isWaitingForHost)
                return;
            isWaitingForHost = true;
            const onVoicesChanged = () => {
                hasHostAnswered = true;
            };
            ReflectCached.apply(addEventListenerCached, speechSynthesis, [
                'voiceschanged',
                onVoicesChanged,
                { capture: true, once: true },
            ]);
            setTimeoutCached(() => {
                if (hasHostAnswered || readHostVoices().length)
                    return;
                ReflectCached.apply(dispatchEventCached, speechSynthesis, [
                    new EventCached('voiceschanged'),
                ]);
            }, hostLoadMs);
        }
        replaceFunction(speechSynthesis, 'getVoices', (func, thisObj, argArray) => {
            const original = ReflectCached.apply(func, thisObj, argArray);
            if (!original.length) {
                if (!voices?.length)
                    return original;
                if (!hasHostAnswered || typeof SpeechSynthesisVoice === 'undefined') {
                    waitForHost(() => ReflectCached.apply(func, thisObj, []));
                    return original;
                }
            }
            hostVoices = original;
            const speechProto = original.length
                ? ObjectCached.getPrototypeOf(original[0])
                : SpeechSynthesisVoice.prototype;
            if (!hasPatchedVoicePrototype) {
                hasPatchedVoicePrototype = true;
                for (const key of voiceKeys) {
                    replaceGetter(speechProto, key, (target, thisArg, getterArgs) => {
                        const voice = profileVoices.get(thisArg);
                        if (voice)
                            return voice[key];
                        return ReflectCached.apply(target, thisArg, getterArgs);
                    });
                }
            }
            return voices.map(x => {
                const voice = ObjectCached.create(speechProto);
                profileVoices.set(voice, x);
                return voice;
            });
        });
        const utteranceVoices = new WeakMap();
        replaceSetter(SpeechSynthesisUtterance.prototype, 'voice', (target, thisArg, argArray) => {
            const voice = argArray[0];
            const profileVoice = profileVoices.get(voice);
            if (!profileVoice) {
                const result = ReflectCached.apply(target, thisArg, argArray);
                utteranceVoices.delete(thisArg);
                return result;
            }
            let hostVoice = null;
            for (const candidate of hostVoices) {
                if (candidate.voiceURI === profileVoice.voiceURI)
                    hostVoice = candidate;
            }
            const result = ReflectCached.apply(target, thisArg, [hostVoice]);
            utteranceVoices.set(thisArg, voice);
            return result;
        });
        replaceGetter(SpeechSynthesisUtterance.prototype, 'voice', (target, thisArg, argArray) => {
            const result = ReflectCached.apply(target, thisArg, argArray);
            return utteranceVoices.get(thisArg) ?? result;
        });
    }
}
