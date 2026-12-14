"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceGetter, replaceFunction, ReflectCached, ObjectCached }, }) {
    if ('WorkerGlobalScope' in self ||
        self.location.protocol === 'https:' ||
        'deviceMemory' in navigator) {
        replaceGetter(self.navigator, 'deviceMemory', () => args.memory, {
            onlyForInstance: true,
        });
    }
    if ('WorkerGlobalScope' in self || self.location.protocol === 'https:') {
        if ('storage' in navigator && navigator.storage && args.storageTib) {
            replaceFunction(self.navigator.storage, 'estimate', async (target, thisArg, argArray) => {
                const result = (await ReflectCached.apply(target, thisArg, argArray));
                result.quota = Math.round(args.storageTib * 1024 * 1024 * 1024 * 1024 * 0.5);
                return result;
            }, { onlyForInstance: true });
        }
        if ('webkitTemporaryStorage' in navigator &&
            'queryUsageAndQuota' in navigator.webkitTemporaryStorage &&
            args.storageTib) {
            replaceFunction(self.navigator.webkitTemporaryStorage, 'queryUsageAndQuota', (target, thisArg, argArray) => {
                return ReflectCached.apply(target, thisArg, [
                    usage => {
                        argArray[0](usage, Math.round(args.storageTib * 1024 * 1024 * 1024 * 1024 * 0.5));
                    },
                ]);
            }, { onlyForInstance: true });
        }
        const memoryInfo = ('memory' in performance && performance.memory) ||
            ('memory' in console && console.memory);
        const memoryInfoPrototype = memoryInfo ? ObjectCached.getPrototypeOf(memoryInfo) : undefined;
        if (memoryInfoPrototype && 'jsHeapSizeLimit' in memoryInfoPrototype) {
            replaceGetter(memoryInfoPrototype, 'jsHeapSizeLimit', (target, thisArg, argArray) => {
                ReflectCached.apply(target, thisArg, argArray);
                return args.maxHeapSize;
            });
        }
    }
}
