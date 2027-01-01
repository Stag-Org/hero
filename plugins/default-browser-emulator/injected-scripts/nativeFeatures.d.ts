import type { ScriptInput } from './_utils';
export type Args = {
    deleteGlobals: string[];
    deleteFromNavigator: string[];
};
export declare function main({ args, utils: { ObjectCached } }: ScriptInput<Args>): void;
