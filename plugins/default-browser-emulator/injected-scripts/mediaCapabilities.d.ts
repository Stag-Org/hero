import type { ScriptInput } from './_utils';
export interface IMediaAnswer {
    supported: boolean;
    smooth: boolean;
    powerEfficient: boolean;
}
export type Args = {
    decoding: Record<string, IMediaAnswer>;
    webRtcEncoding: Record<string, IMediaAnswer>;
    webCodecs: Record<string, Record<string, boolean>>;
};
export declare function main({ args, utils: { replaceFunction, ReflectCached, ObjectCached }, }: ScriptInput<Args>): void;
