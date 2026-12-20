import { IDataSpeechVoices } from '../../interfaces/IBrowserData';

type IVoice = IDataSpeechVoices['voices'][number];

/**
 * The voices speechSynthesis.getVoices() returns for a session's locale. Chrome marks exactly one voice as the
 * default: the operating system's voice for its language. Keep the recorded default when it speaks the locale's
 * language, else pick the first voice for the locale (exact match first, then the same language). Each session gets
 * copies, so one session's locale doesn't change the shared data another session reads.
 */
export default function voicesForLocale(
  voices: IVoice[] | undefined,
  locale: string | undefined,
): IVoice[] | undefined {
  if (!voices) return voices;
  const copies = voices.map(x => ({ ...x }));
  const wanted = locale?.split(',')[0]?.trim().toLowerCase();
  const language = (lang: string): string => lang.split('-')[0].toLowerCase();

  const recorded = copies.find(x => x.default);
  let chosen = recorded;
  if (wanted && (!recorded || language(recorded.lang) !== language(wanted))) {
    chosen =
      copies.find(x => x.lang.toLowerCase() === wanted) ??
      copies.find(x => language(x.lang) === language(wanted)) ??
      recorded;
  }
  for (const voice of copies) voice.default = voice === chosen;
  return copies;
}
