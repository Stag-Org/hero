"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, replaceGetter, ReflectCached, ObjectCached }, }) {
    if (navigator.mediaDevices &&
        navigator.mediaDevices.enumerateDevices &&
        navigator.mediaDevices.enumerateDevices.name !== 'bound reportBlock') {
        const videoDevice = {
            deviceId: args.deviceId ?? '',
            kind: 'videoinput',
            label: '',
            groupId: args.groupId ?? '',
        };
        const addedDevices = new WeakSet();
        for (const key of ObjectCached.keys(videoDevice)) {
            replaceGetter(MediaDeviceInfo.prototype, key, (target, thisArg, argArray) => addedDevices.has(thisArg)
                ? videoDevice[key]
                : ReflectCached.apply(target, thisArg, argArray));
        }
        replaceFunction(MediaDeviceInfo.prototype, 'toJSON', (target, thisArg, argArray) => addedDevices.has(thisArg)
            ? { ...videoDevice }
            : ReflectCached.apply(target, thisArg, argArray));
        replaceFunction(InputDeviceInfo.prototype, 'getCapabilities', (target, thisArg, argArray) => addedDevices.has(thisArg) ? {} : ReflectCached.apply(target, thisArg, argArray));
        replaceFunction(MediaDevices.prototype, 'enumerateDevices', (target, thisArg, argArray) => {
            return ReflectCached.apply(target, thisArg, argArray).then(list => {
                if (list.find(x => x.kind === 'videoinput'))
                    return list;
                const device = ObjectCached.create(InputDeviceInfo.prototype);
                addedDevices.add(device);
                list.push(device);
                return list;
            });
        });
    }
}
