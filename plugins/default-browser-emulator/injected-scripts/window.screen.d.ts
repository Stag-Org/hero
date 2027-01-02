import type { ScriptInput } from './_utils';
export type Args = {
    unAvailHeight?: number;
    unAvailWidth?: number;
    availTop?: number;
    availLeft?: number;
    colorDepth?: number;
};
export declare function main({ args, utils: { replaceGetter, ReflectCached, ObjectCached }, }: ScriptInput<Args>): void;
