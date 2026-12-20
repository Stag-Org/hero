import type { ScriptInput } from './_utils';

export type Args = {
  audioCodecs: any[];
  videoCodecs: any[];
};

/**
 * The codecs WebRTC offers to send are the emulated machine's (#282): a Mac lists H265, a Linux server doesn't.
 * Only the codec list changes; the header extensions stay Chrome's.
 */
export function main({ args, utils: { replaceFunction, ReflectCached } }: ScriptInput<Args>) {
  const { audioCodecs, videoCodecs } = args;

  // a fresh copy each call, as Chrome returns one
  const copy = (codecs: any[]): any[] => codecs.map(codec => ({ ...codec }));

  if (typeof RTCRtpSender !== 'undefined' && typeof RTCRtpSender.getCapabilities === 'function') {
    replaceFunction(RTCRtpSender, 'getCapabilities', (target, thisArg, argArray) => {
      const capabilities = ReflectCached.apply(target, thisArg, argArray) as any;
      // null for a kind Chrome doesn't know
      if (!capabilities || typeof capabilities !== 'object') return capabilities;
      const kind = argArray[0];
      if (kind === 'audio' && audioCodecs?.length) capabilities.codecs = copy(audioCodecs);
      if (kind === 'video' && videoCodecs?.length) capabilities.codecs = copy(videoCodecs);
      return capabilities;
    });
  }
}
