import type { ScriptInput } from './_utils';

export type Args = {
  localIp: string;
  proxyIp: string;
};

export function main({
  args,
  utils: { replaceFunction, replaceGetter, ReflectCached },
}: ScriptInput<Args>) {
  const maskLocalIp = args.localIp;
  const replacementIp = args.proxyIp;
  // a page that replaces String.prototype.replaceAll later must not see these calls
  const replaceAll = String.prototype.replaceAll;

  // every place the real IP appears, not just the first: an SDP lists it once per candidate (#173)
  function mask<T>(value: T): T {
    if (typeof value !== 'string' || !maskLocalIp) return value;
    return ReflectCached.apply(replaceAll, value, [maskLocalIp, replacementIp]) as T;
  }

  if ('RTCIceCandidate' in self && RTCIceCandidate.prototype) {
    replaceGetter(RTCIceCandidate.prototype, 'candidate', (target, thisArg, argArray) =>
      mask(ReflectCached.apply(target, thisArg, argArray)),
    );
    if ('address' in RTCIceCandidate.prototype) {
      // null for a candidate without an address (an end-of-candidates candidate, say)
      replaceGetter(RTCIceCandidate.prototype, 'address', (target, thisArg, argArray) =>
        mask(ReflectCached.apply(target, thisArg, argArray)),
      );
    }
    replaceFunction(RTCIceCandidate.prototype, 'toJSON', (target, thisArg, argArray) => {
      const json = ReflectCached.apply(target, thisArg, argArray) as any;
      if (json && typeof json === 'object') {
        if ('address' in json) json.address = mask(json.address);
        if ('candidate' in json) json.candidate = mask(json.candidate);
      }
      return json;
    });
  }

  if ('RTCSessionDescription' in self && RTCSessionDescription.prototype) {
    replaceGetter(RTCSessionDescription.prototype, 'sdp', (target, thisArg, argArray) =>
      mask(ReflectCached.apply(target, thisArg, argArray)),
    );
    replaceFunction(RTCSessionDescription.prototype, 'toJSON', (target, thisArg, argArray) => {
      const json = ReflectCached.apply(target, thisArg, argArray) as any;
      if (json && typeof json === 'object' && 'sdp' in json) json.sdp = mask(json.sdp);
      return json;
    });
  }
}
