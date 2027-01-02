import type { ScriptInput } from './_utils';

export type Args = {
  audioCodecs: any[];
  videoCodecs: any[];
};

/**
 * The codecs WebRTC offers to send are the emulated machine's (#282): a Mac lists H265, a Linux server doesn't.
 * Only the codec list changes; the header extensions stay Chrome's.
 *
 * Chrome accepts every codec it lists in setCodecPreferences, so there the ones only the emulated machine has are left
 * out: this Chrome can't negotiate them.
 */
export function main({
  args,
  utils: { replaceFunction, ReflectCached, ObjectCached },
}: ScriptInput<Args>) {
  const { audioCodecs, videoCodecs } = args;

  // a fresh copy each call, as Chrome returns one
  const copy = (codecs: any[]): any[] => codecs.map(codec => ({ ...codec }));

  const isArray = Array.isArray;
  const codecKey = (codec: any): string =>
    `${codec?.mimeType}|${codec?.clockRate}|${codec?.channels ?? ''}|${codec?.sdpFmtpLine ?? ''}`.toLowerCase();

  if (
    typeof RTCRtpTransceiver !== 'undefined' &&
    typeof RTCRtpTransceiver.prototype.setCodecPreferences === 'function' &&
    typeof RTCRtpSender !== 'undefined' &&
    typeof RTCRtpSender.getCapabilities === 'function'
  ) {
    const getHostCapabilities = RTCRtpSender.getCapabilities;
    const isMissingOnHost: Record<string, boolean> = ObjectCached.create(null);
    let hasComparedHost = false;
    const compareHost = (): void => {
      if (hasComparedHost) return;
      hasComparedHost = true;
      for (const codec of [...(audioCodecs ?? []), ...(videoCodecs ?? [])]) {
        isMissingOnHost[codecKey(codec)] = true;
      }
      for (const kind of ['audio', 'video']) {
        const host = ReflectCached.apply(getHostCapabilities, RTCRtpSender, [kind]) as any;
        for (const codec of host?.codecs ?? []) isMissingOnHost[codecKey(codec)] = false;
      }
    };

    replaceFunction(
      RTCRtpTransceiver.prototype,
      'setCodecPreferences',
      (target, thisArg, argArray) => {
        try {
          return ReflectCached.apply(target, thisArg, argArray);
        } catch (error) {
          const codecs = argArray[0];
          if (!isArray(codecs)) throw error;
          compareHost();
          const supported: any[] = [];
          let hasMediaCodec = false;
          for (const codec of codecs) {
            if (isMissingOnHost[codecKey(codec)]) continue;
            supported[supported.length] = codec;
            if (!/\/(rtx|red|ulpfec|flexfec-03|cn)$/i.test(codec?.mimeType)) hasMediaCodec = true;
          }
          if (supported.length === codecs.length) throw error;
          // Chrome rejects a list of only repair formats; an empty one means its default order
          return ReflectCached.apply(target, thisArg, [hasMediaCodec ? supported : []]);
        }
      },
    );
  }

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
