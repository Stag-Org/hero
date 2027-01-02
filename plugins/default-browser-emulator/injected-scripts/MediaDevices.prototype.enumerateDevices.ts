import type { ScriptInput } from './_utils';

export type Args = {
  deviceId?: string;
  groupId?: string;
};

export function main({
  args,
  utils: { replaceFunction, replaceGetter, ReflectCached, ObjectCached },
}: ScriptInput<Args>) {
  if (
    navigator.mediaDevices &&
    navigator.mediaDevices.enumerateDevices &&
    navigator.mediaDevices.enumerateDevices.name !== 'bound reportBlock'
  ) {
    const videoDevice = {
      deviceId: args.deviceId ?? '',
      kind: 'videoinput',
      label: '',
      groupId: args.groupId ?? '',
    };
    // the cameras Hero added: objects of Chrome's own class, whose getters need an answer for them
    const addedDevices = new WeakSet<object>();
    for (const key of ObjectCached.keys(videoDevice)) {
      replaceGetter(
        MediaDeviceInfo.prototype,
        key as keyof MediaDeviceInfo,
        (target, thisArg, argArray) =>
          addedDevices.has(thisArg)
            ? videoDevice[key]
            : ReflectCached.apply(target, thisArg, argArray),
      );
    }
    replaceFunction(MediaDeviceInfo.prototype, 'toJSON', (target, thisArg, argArray) =>
      addedDevices.has(thisArg)
        ? { ...videoDevice }
        : ReflectCached.apply(target, thisArg, argArray),
    );
    // Chrome reports no capabilities either until the page may use the camera
    replaceFunction(InputDeviceInfo.prototype, 'getCapabilities', (target, thisArg, argArray) =>
      addedDevices.has(thisArg) ? {} : ReflectCached.apply(target, thisArg, argArray),
    );
    replaceFunction(MediaDevices.prototype, 'enumerateDevices', (target, thisArg, argArray) => {
      return (ReflectCached.apply(target, thisArg, argArray) as Promise<any>).then(list => {
        if (list.find(x => x.kind === 'videoinput')) return list;
        const device = ObjectCached.create(InputDeviceInfo.prototype);
        addedDevices.add(device);
        list.push(device);
        return list;
      });
    });
  }
}
