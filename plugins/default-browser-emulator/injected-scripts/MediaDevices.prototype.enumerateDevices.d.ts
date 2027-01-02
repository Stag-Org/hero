import type { ScriptInput } from './_utils';
export type Args = {
    deviceId?: string;
    groupId?: string;
};
export declare function main({ args, utils: { replaceFunction, replaceGetter, ReflectCached, ObjectCached }, }: ScriptInput<Args>): void;
