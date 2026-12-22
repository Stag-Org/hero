"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, replaceGetter, ReflectCached }, }) {
    const maskLocalIp = args.localIp;
    const replacementIp = args.proxyIp;
    const replaceAll = String.prototype.replaceAll;
    function mask(value) {
        if (typeof value !== 'string' || !maskLocalIp)
            return value;
        return ReflectCached.apply(replaceAll, value, [maskLocalIp, replacementIp]);
    }
    if ('RTCIceCandidate' in self && RTCIceCandidate.prototype) {
        replaceGetter(RTCIceCandidate.prototype, 'candidate', (target, thisArg, argArray) => mask(ReflectCached.apply(target, thisArg, argArray)));
        if ('address' in RTCIceCandidate.prototype) {
            replaceGetter(RTCIceCandidate.prototype, 'address', (target, thisArg, argArray) => mask(ReflectCached.apply(target, thisArg, argArray)));
        }
        replaceFunction(RTCIceCandidate.prototype, 'toJSON', (target, thisArg, argArray) => {
            const json = ReflectCached.apply(target, thisArg, argArray);
            if (json && typeof json === 'object') {
                if ('address' in json)
                    json.address = mask(json.address);
                if ('candidate' in json)
                    json.candidate = mask(json.candidate);
            }
            return json;
        });
    }
    if ('RTCSessionDescription' in self && RTCSessionDescription.prototype) {
        replaceGetter(RTCSessionDescription.prototype, 'sdp', (target, thisArg, argArray) => mask(ReflectCached.apply(target, thisArg, argArray)));
        replaceFunction(RTCSessionDescription.prototype, 'toJSON', (target, thisArg, argArray) => {
            const json = ReflectCached.apply(target, thisArg, argArray);
            if (json && typeof json === 'object' && 'sdp' in json)
                json.sdp = mask(json.sdp);
            return json;
        });
    }
}
