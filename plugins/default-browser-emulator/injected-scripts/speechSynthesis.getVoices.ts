import type { ScriptInput } from './_utils';

export type Args = {
  voices: any;
};

export function main({
  args,
  utils: { replaceFunction, ReflectCached, ObjectCached, replaceGetter },
}: ScriptInput<Args>) {
  if ('speechSynthesis' in self) {
    // @ts-ignore
    const { voices } = args;
    const voiceKeys = ['name', 'lang', 'default', 'voiceURI', 'localService'] as const;
    // the profile's voice behind each voice object Hero returns
    const profileVoices = new WeakMap<object, any>();
    let hasPatchedVoicePrototype = false;

    replaceFunction(speechSynthesis, 'getVoices', (func, thisObj, argArray) => {
      const original = ReflectCached.apply(func, thisObj, argArray) as any;
      if (!original.length) return original;
      const speechProto = ObjectCached.getPrototypeOf(original[0]);
      // Patched once, on the prototype: patching each voice redefined the prototype's getters on every call (#98)
      if (!hasPatchedVoicePrototype) {
        hasPatchedVoicePrototype = true;
        for (const key of voiceKeys) {
          replaceGetter(speechProto, key, (target, thisArg, getterArgs) => {
            const voice = profileVoices.get(thisArg);
            if (voice) return voice[key];
            return ReflectCached.apply(target, thisArg, getterArgs);
          });
        }
      }
      return voices.map(x => {
        const voice: SpeechSynthesisVoice = ObjectCached.create(speechProto);
        profileVoices.set(voice, x);
        return voice;
      });
    });
  }
}
