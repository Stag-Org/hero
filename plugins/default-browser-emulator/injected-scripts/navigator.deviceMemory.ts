import type { ScriptInput } from './_utils';

export type Args = {
  memory: number;
  maxHeapSize: number;
  /** Chrome's MemoryInfo buckets, smallest first (lib/Devices memorySizeBuckets) */
  heapSizeBuckets: number[];
  /** false when Chrome's own limit on this machine already rounds like the device's (lib/Devices) */
  patchHeapSizeLimit: boolean;
  // unset when the device catalog had no match
  storageTib?: number;
};

export function main({
  args,
  utils: { replaceGetter, replaceFunction, ReflectCached, ObjectCached },
}: ScriptInput<Args>) {
  // only in secure contexts: not in an https frame under an http page, or in that page's workers
  if ('deviceMemory' in self.navigator) {
    // Every navigator of the session reports the same device, also one from another frame (#98). Chrome's getter
    // runs first, so a call on anything that isn't a navigator throws its own error.
    replaceGetter(
      self.navigator,
      'deviceMemory' as keyof Navigator,
      (target, thisArg, argArray) => {
        ReflectCached.apply(target, thisArg, argArray);
        return args.memory;
      },
    );
  }

  const storageTib = args.storageTib;
  if ('WorkerGlobalScope' in self || self.location.protocol === 'https:') {
    if ('storage' in navigator && navigator.storage && storageTib) {
      replaceFunction(self.navigator.storage, 'estimate', async (target, thisArg, argArray) => {
        const result = (await ReflectCached.apply(target, thisArg, argArray)) as any;
        result.quota = Math.round(storageTib * 1024 * 1024 * 1024 * 1024 * 0.5);
        return result;
      });
    }

    if (
      'webkitTemporaryStorage' in navigator &&
      'queryUsageAndQuota' in (navigator as any).webkitTemporaryStorage &&
      storageTib
    ) {
      replaceFunction(
        (self.navigator as any).webkitTemporaryStorage,
        'queryUsageAndQuota',
        (target, thisArg, argArray) => {
          const onSuccess = argArray[0];
          // Chrome throws its own error
          if (typeof onSuccess !== 'function')
            return ReflectCached.apply(target, thisArg, argArray);
          // the rest holds the page's error callback
          const [, ...rest] = argArray;
          return ReflectCached.apply(target, thisArg, [
            usage => {
              onSuccess(usage, Math.round(storageTib * 1024 * 1024 * 1024 * 1024 * 0.5));
            },
            ...rest,
          ]);
        },
      );
    }
  }

  // Not limited to secure contexts like the storage estimate above: http pages and their workers have
  // performance.memory and console.memory too (#183)
  {
    // performance.memory and console.memory are MemoryInfo objects. Patch MemoryInfo.prototype once: patching
    // each object as it is read redefines the prototype on every read. The original getter runs first, so a
    // wrong `this` fails with Chrome's own error.
    //
    // Reading one to find the prototype fills Chrome's per-thread heap size cache (#72). console.memory is always
    // rounded to Chrome's buckets and keeps the cache for 20 minutes; performance.memory is precise in a process
    // locked to one site and refreshes the cache after 50 ms. Read console.memory, so a page that reads
    // console.memory gets rounded values as in Chrome. Reading performance.memory here made every later
    // console.memory read precise. Either read is still seen by a page that reads performance.memory in the
    // next 50 ms (rounded where Chrome is precise), so read nothing when Chrome's own limit already rounds
    // like the device's.
    const memoryInfo =
      args.patchHeapSizeLimit &&
      (('memory' in console && (console as any).memory) ||
        ('memory' in performance && (performance as any).memory));
    const memoryInfoPrototype = memoryInfo ? ObjectCached.getPrototypeOf(memoryInfo) : undefined;
    if (memoryInfoPrototype && 'jsHeapSizeLimit' in memoryInfoPrototype) {
      const buckets = args.heapSizeBuckets;
      const quantize = (size: number): number => {
        for (let i = 0; i < buckets.length; i += 1) if (size <= buckets[i]) return buckets[i];
        return buckets[buckets.length - 1];
      };
      const isBucket = (size: number): boolean => {
        for (let i = 0; i < buckets.length; i += 1) if (size === buckets[i]) return true;
        return false;
      };
      const emulatedRounded = quantize(args.maxHeapSize);
      replaceGetter(memoryInfoPrototype, 'jsHeapSizeLimit', (target, thisArg, argArray) => {
        const hostLimit = ReflectCached.apply(target, thisArg, argArray);
        // Rounded read: report the emulated limit rounded the same way
        if (typeof hostLimit !== 'number' || isBucket(hostLimit)) return emulatedRounded;
        // Precise read: the emulated limit. (Chrome on Linux reports V8's own limit, 4395630592 on a 16 GB machine,
        // where macOS and Windows Chrome report 3760000000: #270.)
        return args.maxHeapSize;
      });
    }
  }
}
