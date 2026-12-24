import type { ScriptInput } from './_utils';
export type Args = {
    playable: Record<string, 'probably' | 'maybe'>;
    recordable: string[];
};
export declare function main({ args, utils: { replaceFunction, ReflectCached, ObjectCached }, }: ScriptInput<Args>): void;
