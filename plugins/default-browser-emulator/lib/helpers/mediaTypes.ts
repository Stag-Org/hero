import type { Args as MediaTypesArgs } from '../../injected-scripts/mediaTypes';
import { IDataCodecs } from '../../interfaces/IBrowserData';

/**
 * Turns the media types a real browser could play and record for DoubleAgent (browser-codecs audioSupport and
 * videoSupport) into the mediaTypes script's arguments (#282). Returns undefined when the data has none.
 */
export default function mediaTypes(codecs: IDataCodecs | undefined): MediaTypesArgs | undefined {
  const supports = [codecs?.audioSupport, codecs?.videoSupport].filter(
    support => support && typeof support === 'object',
  );
  if (!supports.length) return undefined;

  const args: MediaTypesArgs = { playable: {}, recordable: [] };
  const recordable = new Set<string>();
  // the same type asked of an audio and a video element gets the same answer: one list for both
  for (const support of supports) {
    for (const type of strings(support.maybePlays)) args.playable[type] ??= 'maybe';
    for (const type of strings(support.probablyPlays)) args.playable[type] = 'probably';
    for (const type of strings(support.recordingFormats)) recordable.add(type);
  }
  args.recordable = [...recordable];
  if (!Object.keys(args.playable).length && !args.recordable.length) return undefined;
  return args;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(x => typeof x === 'string') : [];
}
