import type { ScriptInput } from './_utils';

export interface IMediaAnswer {
  supported: boolean;
  smooth: boolean;
  powerEfficient: boolean;
}

export type Args = {
  // by codec family (h264, hevc, vp8, vp9, av1, aac, opus, flac, mp3): what the emulated machine answers for a file
  decoding: Record<string, IMediaAnswer>;
  // by codec family: what it answers for a WebRTC encoding
  webRtcEncoding: Record<string, IMediaAnswer>;
  // by WebCodecs class, then codec family ("h264-hardware" for an encoder asked to prefer hardware)
  webCodecs: Record<string, Record<string, boolean>>;
};

/**
 * Media questions get the emulated machine's answers, not the host's (#269). A Linux server without a GPU says H.264
 * isn't power efficient and that it has no HEVC or AAC encoder, where a Mac or Windows desktop says the opposite.
 *
 * Chrome still answers first: a config it rejects keeps its error, and families with no recorded answer keep Chrome's
 * own. Only the support flags change: the result objects are plain dictionaries, so nothing else about them differs.
 */
export function main({
  args,
  utils: { replaceFunction, ReflectCached, ObjectCached },
}: ScriptInput<Args>) {
  const { decoding, webRtcEncoding, webCodecs } = args;
  // a page that replaces Promise.prototype.then later must not see these calls
  const promiseThen = Promise.prototype.then;
  const then = (promise: Promise<any>, onFulfilled: (value: any) => any): Promise<any> =>
    ReflectCached.apply(promiseThen, promise, [onFulfilled]) as Promise<any>;

  function codecFamily(codec: unknown): string | undefined {
    if (typeof codec !== 'string') return undefined;
    const value = codec.trim().replace(/^"|"$/g, '').toLowerCase();
    if (/^(avc1|avc3)(\.|$)/.test(value) || value === 'h264') return 'h264';
    if (/^(hvc1|hev1)(\.|$)/.test(value) || value === 'h265' || value === 'hevc') return 'hevc';
    if (/^vp0?8(\.|$)/.test(value)) return 'vp8';
    if (/^vp0?9(\.|$)/.test(value)) return 'vp9';
    if (/^av0?1(\.|$)/.test(value)) return 'av1';
    if (/^mp4a\.40(\.|$)/.test(value) || value === 'aac') return 'aac';
    if (value === 'mp3' || value === 'mp4a.69' || value === 'mp4a.6b') return 'mp3';
    if (value === 'opus' || value === 'flac') return value;
    return undefined;
  }

  // 'video/mp4; codecs="avc1.640028"' -> h264; 'audio/flac' -> flac. Several codecs in one type -> undefined
  function contentTypeFamily(contentType: unknown): string | undefined {
    if (typeof contentType !== 'string') return undefined;
    const [mimeType, ...params] = contentType.split(';');
    const codecsParam = params.map(x => x.trim()).find(x => x.toLowerCase().startsWith('codecs='));
    if (codecsParam) {
      const codecs = codecsParam.slice('codecs='.length).replace(/"/g, '').split(',');
      return codecs.length === 1 ? codecFamily(codecs[0]) : undefined;
    }
    const subtype = mimeType.trim().toLowerCase().split('/')[1];
    if (subtype === 'mpeg') return 'mp3';
    return codecFamily(subtype);
  }

  function applyAnswers(info: any, config: any, answers: Record<string, IMediaAnswer>): any {
    if (!info || typeof info !== 'object' || !config || typeof config !== 'object') return info;
    // encrypted media goes through the key system, which has its own answers
    if (config.keySystemConfiguration) return info;
    const parts = [config.video, config.audio].filter(Boolean);
    if (!parts.length) return info;
    const recorded = parts.map(part => answers[contentTypeFamily(part.contentType) ?? '']);
    if (recorded.some(x => !x)) return info;
    const supported = recorded.every(x => x.supported);
    info.supported = supported;
    info.smooth = supported && recorded.every(x => x.smooth);
    info.powerEfficient = supported && recorded.every(x => x.powerEfficient);
    return info;
  }

  if (typeof MediaCapabilities !== 'undefined' && MediaCapabilities.prototype) {
    if (ObjectCached.keys(decoding).length) {
      replaceFunction(MediaCapabilities.prototype, 'decodingInfo', (target, thisArg, argArray) => {
        const result = ReflectCached.apply(target, thisArg, argArray) as Promise<any>;
        const config = argArray[0];
        // the answers were recorded for files; Media Source plays through the same decoders
        if (!config || (config.type !== 'file' && config.type !== 'media-source')) return result;
        return then(result, info => applyAnswers(info, config, decoding));
      });
    }
    if (ObjectCached.keys(webRtcEncoding).length) {
      replaceFunction(MediaCapabilities.prototype, 'encodingInfo', (target, thisArg, argArray) => {
        const result = ReflectCached.apply(target, thisArg, argArray) as Promise<any>;
        const config = argArray[0];
        if (!config || config.type !== 'webrtc') return result;
        return then(result, info => applyAnswers(info, config, webRtcEncoding));
      });
    }
  }

  for (const [className, answers] of ObjectCached.entries(webCodecs)) {
    const WebCodec = (self as any)[className];
    if (typeof WebCodec !== 'function' || typeof WebCodec.isConfigSupported !== 'function')
      continue;
    replaceFunction(WebCodec, 'isConfigSupported', (target, thisArg, argArray) => {
      const result = ReflectCached.apply(target, thisArg, argArray) as Promise<any>;
      const config = argArray[0];
      const family = codecFamily(config?.codec);
      if (!family) return result;
      const key =
        className === 'VideoEncoder' && config.hardwareAcceleration === 'prefer-hardware'
          ? `${family}-hardware`
          : family;
      const supported = answers[key];
      if (typeof supported !== 'boolean') return result;
      return then(result, support => {
        if (support && typeof support === 'object') support.supported = supported;
        return support;
      });
    });
  }
}
