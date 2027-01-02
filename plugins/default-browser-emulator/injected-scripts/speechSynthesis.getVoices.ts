import type { ScriptInput } from './_utils';

export type Args = {
  voices: any;
};

export function main({
  args,
  utils: { replaceFunction, ReflectCached, ObjectCached, replaceGetter, replaceSetter },
}: ScriptInput<Args>) {
  if ('speechSynthesis' in self) {
    // @ts-ignore
    const { voices } = args;
    const voiceKeys = ['name', 'lang', 'default', 'voiceURI', 'localService'] as const;
    // the profile's voice behind each voice object Hero returns
    const profileVoices = new WeakMap<object, any>();
    let hasPatchedVoicePrototype = false;
    let hostVoices: any[] = [];

    // Chrome's list is empty until its voices have loaded, and stays empty on a host without any. Only once it had the
    // time to load is an empty list the host's answer, which the profile's voices then replace.
    const hostLoadMs = 250;
    let isWaitingForHost = false;
    let hasHostAnswered = false;
    const setTimeoutCached = setTimeout;
    const addEventListenerCached = EventTarget.prototype.addEventListener;
    const dispatchEventCached = EventTarget.prototype.dispatchEvent;
    const EventCached = Event;

    function waitForHost(readHostVoices: () => any[]): void {
      if (isWaitingForHost) return;
      isWaitingForHost = true;
      // captured, so this runs before the page's own listeners
      const onVoicesChanged = (): void => {
        hasHostAnswered = true;
      };
      ReflectCached.apply(addEventListenerCached, speechSynthesis, [
        'voiceschanged',
        onVoicesChanged,
        { capture: true, once: true },
      ]);
      setTimeoutCached(() => {
        if (hasHostAnswered || readHostVoices().length) return;
        // the event a page waits for when its first getVoices() was empty
        ReflectCached.apply(dispatchEventCached, speechSynthesis, [
          new EventCached('voiceschanged'),
        ]);
      }, hostLoadMs);
    }

    replaceFunction(speechSynthesis, 'getVoices', (func, thisObj, argArray) => {
      const original = ReflectCached.apply(func, thisObj, argArray) as any;
      if (!original.length) {
        if (!voices?.length) return original;
        if (!hasHostAnswered || typeof SpeechSynthesisVoice === 'undefined') {
          waitForHost(() => ReflectCached.apply(func, thisObj, []) as any[]);
          return original;
        }
      }
      hostVoices = original;
      const speechProto = original.length
        ? ObjectCached.getPrototypeOf(original[0])
        : SpeechSynthesisVoice.prototype;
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

    // Chrome only takes its own voices: it speaks with the host's voice of the same name, or else its default one, and
    // the page reads back the voice it set
    const utteranceVoices = new WeakMap<object, object>();
    replaceSetter(SpeechSynthesisUtterance.prototype, 'voice', (target, thisArg, argArray) => {
      const voice = argArray[0];
      const profileVoice = profileVoices.get(voice);
      if (!profileVoice) {
        const result = ReflectCached.apply(target, thisArg, argArray);
        utteranceVoices.delete(thisArg);
        return result;
      }
      let hostVoice: any = null;
      for (const candidate of hostVoices) {
        if (candidate.voiceURI === profileVoice.voiceURI) hostVoice = candidate;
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
