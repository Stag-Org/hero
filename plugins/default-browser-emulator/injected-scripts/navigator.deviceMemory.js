"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceGetter, replaceFunction, ReflectCached, ObjectCached }, }) {
    if ('WorkerGlobalScope' in self ||
        self.location.protocol === 'https:' ||
        'deviceMemory' in navigator) {
        replaceGetter(self.navigator, 'deviceMemory', (target, thisArg, argArray) => {
            ReflectCached.apply(target, thisArg, argArray);
            return args.memory;
        });
    }
    const storageTib = args.storageTib;
    if ('WorkerGlobalScope' in self || self.location.protocol === 'https:') {
        if ('storage' in navigator && navigator.storage && storageTib) {
            replaceFunction(self.navigator.storage, 'estimate', async (target, thisArg, argArray) => {
                const result = (await ReflectCached.apply(target, thisArg, argArray));
                result.quota = Math.round(storageTib * 1024 * 1024 * 1024 * 1024 * 0.5);
                return result;
            });
        }
        if ('webkitTemporaryStorage' in navigator &&
            'queryUsageAndQuota' in navigator.webkitTemporaryStorage &&
            storageTib) {
            replaceFunction(self.navigator.webkitTemporaryStorage, 'queryUsageAndQuota', (target, thisArg, argArray) => {
                const onSuccess = argArray[0];
                if (typeof onSuccess !== 'function')
                    return ReflectCached.apply(target, thisArg, argArray);
                const [, ...rest] = argArray;
                return ReflectCached.apply(target, thisArg, [
                    usage => {
                        onSuccess(usage, Math.round(storageTib * 1024 * 1024 * 1024 * 1024 * 0.5));
                    },
                    ...rest,
                ]);
            });
        }
    }
    {
        const memoryInfo = args.patchHeapSizeLimit &&
            (('memory' in console && console.memory) ||
                ('memory' in performance && performance.memory));
        const memoryInfoPrototype = memoryInfo ? ObjectCached.getPrototypeOf(memoryInfo) : undefined;
        if (memoryInfoPrototype && 'jsHeapSizeLimit' in memoryInfoPrototype) {
            const buckets = args.heapSizeBuckets;
            const quantize = (size) => {
                for (let i = 0; i < buckets.length; i += 1)
                    if (size <= buckets[i])
                        return buckets[i];
                return buckets[buckets.length - 1];
            };
            const isBucket = (size) => {
                for (let i = 0; i < buckets.length; i += 1)
                    if (size === buckets[i])
                        return true;
                return false;
            };
            const emulatedRounded = quantize(args.maxHeapSize);
            replaceGetter(memoryInfoPrototype, 'jsHeapSizeLimit', (target, thisArg, argArray) => {
                const hostLimit = ReflectCached.apply(target, thisArg, argArray);
                if (typeof hostLimit !== 'number' || isBucket(hostLimit))
                    return emulatedRounded;
                return args.maxHeapSize;
            });
        }
    }
}
