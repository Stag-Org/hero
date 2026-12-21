import type { ScriptInput } from './_utils';
export type Args = {
    memory: number;
    maxHeapSize: number;
    heapSizeBuckets: number[];
    patchHeapSizeLimit: boolean;
    storageTib?: number;
};
export declare function main({ args, utils: { replaceGetter, replaceFunction, ReflectCached, ObjectCached }, }: ScriptInput<Args>): void;
