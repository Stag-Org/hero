import type { ScriptInput } from './_utils';
type ParameterValue = string | number | boolean | number[];
export type Args = {
    parameters?: Record<string, ParameterValue>;
    webGl2Parameters?: Record<string, ParameterValue>;
    extensions?: string[];
    webGl2Extensions?: string[];
    shaderPrecisionFormats?: Record<string, [number, number, number]>;
};
export declare function main({ args, utils: { ReflectCached, replaceFunction, replaceGetter }, }: ScriptInput<Args>): void;
export {};
