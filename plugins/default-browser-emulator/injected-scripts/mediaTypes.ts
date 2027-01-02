import type { ScriptInput } from './_utils';

export type Args = {
  // the emulated machine's canPlayType answers for the media types DoubleAgent asked it about. Types it answered ''
  // to are left out: DoubleAgent asks every container with every codec, so a missing type means "no"
  playable: Record<string, 'probably' | 'maybe'>;
  // the media types its MediaRecorder.isTypeSupported said yes to
  recordable: string[];
};

/**
 * Which media types a page can play and record are the emulated machine's, not the host's (#282). A Linux server
 * can't record MP4 with AAC, where a Mac or Windows desktop can.
 *
 * A type the real browser was asked about gets its recorded answer. Another type gets the answer for its container and
 * each of its codecs' families, so 'video/mp4; codecs="hvc1.2.4.L120.90"' says what the machine said for HEVC in MP4.
 * HEVC needs this Chrome to have it too: a page that picks it on a wrong yes fails (O12.32).
 * A codec Hero can't place, a container the machine was never asked about and extra parameters keep Chrome's answer.
 */
export function main({
  args,
  utils: { replaceFunction, ReflectCached, ObjectCached },
}: ScriptInput<Args>) {
  const { playable, recordable } = args;

  // only codecs DoubleAgent asks about: a family missing from the answers then means the machine has no such codec
  function codecFamily(codec: string): string | undefined {
    const value = codec.toLowerCase();
    if (/^(avc1|avc3)(\.|$)/.test(value)) return 'h264';
    if (/^(hvc1|hev1)(\.|$)/.test(value)) return 'hevc';
    if (/^(dvhe|dvh1)(\.|$)/.test(value)) return 'dolby-vision';
    if (/^vp0?8(\.|$)/.test(value)) return 'vp8';
    if (/^vp0?9(\.|$)/.test(value)) return 'vp9';
    if (/^mp4a\.40(\.|$)/.test(value)) return 'aac';
    if (/^(mp3|mp4a\.69|mp4a\.6b)$/.test(value)) return 'mp3';
    if (/^(ac-3|mp4a\.a5)$/.test(value)) return 'ac3';
    if (/^(ec-3|mp4a\.a6)$/.test(value)) return 'eac3';
    if (/^(mhm1|mha1)(\.|$)/.test(value)) return 'mpegh';
    if (/^(opus|vorbis|pcm|theora)$/.test(value)) return value;
    return undefined;
  }

  interface IMediaType {
    container: string;
    // the container and codecs, spelled one way
    key: string;
    // undefined when a codec has no family here
    families?: string[];
    hasHevc: boolean;
  }

  // 'video/mp4; codecs="avc1.42E01E, mp4a.40.2"' -> video/mp4 with h264 and aac. Other parameters -> undefined
  function parse(type: string): IMediaType | undefined {
    const [mimeType, ...params] = type.split(';');
    const container = mimeType.trim().toLowerCase();
    if (!container) return undefined;
    let codecs: string[] = [];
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
      families: families.every(Boolean) ? (families as string[]) : undefined,
      hasHevc: families.includes('hevc'),
    };
  }

  // answers as numbers (0 = no) so several codecs combine to the weakest
  function answerer(
    recorded: Record<string, number>,
  ): (type: string, chromeAnswer: number, askChrome: (type: string) => number) => number {
    // no prototype: a page asking about 'constructor' must not find Object's
    const byKey: Record<string, number> = ObjectCached.create(null);
    const containers: Record<string, boolean> = ObjectCached.create(null);
    // container|family -> the best answer for one codec of that family, and a type that got it
    const byFamily: Record<string, { answer: number; type: string }> = ObjectCached.create(null);
    for (const [type, answer] of ObjectCached.entries(recorded)) {
      const mediaType = parse(type);
      if (!mediaType) continue;
      byKey[mediaType.key] = answer;
      containers[mediaType.container] = true;
      if (mediaType.families?.length !== 1) continue;
      const familyKey = `${mediaType.container}|${mediaType.families[0]}`;
      if (!byFamily[familyKey] || byFamily[familyKey].answer < answer) {
        byFamily[familyKey] = { answer, type };
      }
    }

    return (type, chromeAnswer, askChrome) => {
      const mediaType = parse(type);
      if (!mediaType || !containers[mediaType.container]) return chromeAnswer;
      if (mediaType.hasHevc && chromeAnswer === 0) return 0;
      if (mediaType.key in byKey) return byKey[mediaType.key];
      if (!mediaType.families?.length) return chromeAnswer;

      const answers = mediaType.families.map(
        family => byFamily[`${mediaType.container}|${family}`],
      );
      if (answers.some(x => !x)) return 0;
      const machineAnswer = Math.min(...answers.map(x => x.answer));
      if (chromeAnswer > 0) return Math.min(chromeAnswer, machineAnswer);
      // Chrome said no. If it has every one of these codecs, the type itself is wrong (a bad profile, say): keep no
      if (answers.every(x => askChrome(x.type) > 0)) return 0;
      return machineAnswer;
    };
  }

  const playAnswers = ['', 'maybe', 'probably'];

  if (typeof HTMLMediaElement !== 'undefined' && ObjectCached.keys(playable).length) {
    const recorded: Record<string, number> = {};
    for (const [type, answer] of ObjectCached.entries(playable)) {
      recorded[type] = playAnswers.indexOf(answer);
    }
    const answer = answerer(recorded);
    replaceFunction(HTMLMediaElement.prototype, 'canPlayType', (target, thisArg, argArray) => {
      const result = ReflectCached.apply(target, thisArg, argArray);
      const type = argArray[0];
      if (typeof type !== 'string' || typeof result !== 'string') return result;
      const askChrome = (other: string): number =>
        playAnswers.indexOf(ReflectCached.apply(target, thisArg, [other]) as string);
      return playAnswers[answer(type, playAnswers.indexOf(result), askChrome)];
    });
  }

  if (
    typeof MediaRecorder !== 'undefined' &&
    typeof MediaRecorder.isTypeSupported === 'function' &&
    recordable.length
  ) {
    const recorded: Record<string, number> = {};
    for (const type of recordable) recorded[type] = 1;
    const answer = answerer(recorded);
    replaceFunction(MediaRecorder, 'isTypeSupported', (target, thisArg, argArray) => {
      const result = ReflectCached.apply(target, thisArg, argArray);
      const type = argArray[0];
      // '' asks about the default format
      if (typeof type !== 'string' || !type || typeof result !== 'boolean') return result;
      const askChrome = (other: string): number =>
        ReflectCached.apply(target, thisArg, [other]) ? 1 : 0;
      return answer(type, result ? 1 : 0, askChrome) > 0;
    });
  }
}
