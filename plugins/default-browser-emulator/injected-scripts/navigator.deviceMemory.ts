import type { ScriptInput } from './_utils';

export type Args = {
  memory: number;
  maxHeapSize: number;
  storageTib: number;
};

export function main({
  args,
  utils: { replaceGetter, replaceFunction, ReflectCached, ObjectCached },
}: ScriptInput<Args>) {
  if (
    'WorkerGlobalScope' in self ||
    self.location.protocol === 'https:' ||
    'deviceMemory' in navigator
  ) {
    replaceGetter(self.navigator, 'deviceMemory' as keyof Navigator, () => args.memory, {
      onlyForInstance: true,
    });
  }

  if ('WorkerGlobalScope' in self || self.location.protocol === 'https:') {
    if ('storage' in navigator && navigator.storage && args.storageTib) {
      replaceFunction(
        self.navigator.storage,
        'estimate',
        async (target, thisArg, argArray) => {
          const result = (await ReflectCached.apply(target, thisArg, argArray)) as any;
          result.quota = Math.round(args.storageTib * 1024 * 1024 * 1024 * 1024 * 0.5);
          return result;
        },
        { onlyForInstance: true },
      );
    }

    if (
      'webkitTemporaryStorage' in navigator &&
      'queryUsageAndQuota' in (navigator as any).webkitTemporaryStorage &&
      args.storageTib
    ) {
      replaceFunction(
        (self.navigator as any).webkitTemporaryStorage,
        'queryUsageAndQuota',
        (target, thisArg, argArray) => {
          return ReflectCached.apply(target, thisArg, [
            usage => {
              (argArray[0] as any)(
                usage,
                Math.round(args.storageTib * 1024 * 1024 * 1024 * 1024 * 0.5),
              );
            },
          ]);
        },
        { onlyForInstance: true },
      );
    }
    // performance.memory and console.memory are MemoryInfo objects. Patch MemoryInfo.prototype once: patching
    // each object as it is read redefines the prototype on every read. The original getter runs first, so a
    // wrong `this` fails with Chrome's own error.
    const memoryInfo =
      ('memory' in performance && (performance as any).memory) ||
      ('memory' in console && (console as any).memory);
    const memoryInfoPrototype = memoryInfo ? ObjectCached.getPrototypeOf(memoryInfo) : undefined;
    if (memoryInfoPrototype && 'jsHeapSizeLimit' in memoryInfoPrototype) {
      replaceGetter(memoryInfoPrototype, 'jsHeapSizeLimit', (target, thisArg, argArray) => {
        ReflectCached.apply(target, thisArg, argArray);
        return args.maxHeapSize;
      });
    }
  }
}
