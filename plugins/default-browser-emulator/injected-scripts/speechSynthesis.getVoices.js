"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, ReflectCached, ObjectCached, replaceGetter }, }) {
    if ('speechSynthesis' in self) {
        const { voices } = args;
        const voiceKeys = ['name', 'lang', 'default', 'voiceURI', 'localService'];
        const profileVoices = new WeakMap();
        let hasPatchedVoicePrototype = false;
        replaceFunction(speechSynthesis, 'getVoices', (func, thisObj, argArray) => {
            const original = ReflectCached.apply(func, thisObj, argArray);
            if (!original.length)
                return original;
            const speechProto = ObjectCached.getPrototypeOf(original[0]);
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
    }
}
