import type { ScriptInput } from './_utils';
export type Args = {
    userAgentString: string;
    platform: string;
    headless: boolean;
    pdfViewerEnabled: boolean;
    userAgentData: IUserAgentData | null;
    replaceUserAgentData: boolean;
    rtt?: number;
};
type IUserAgentData = {
    brands: {
        brand: string;
        version: string;
    }[];
    fullVersionList: {
        brand: string;
        version: string;
    }[];
    platform: string;
    platformVersion: string;
    uaFullVersion: string;
    architecture: string;
    bitness: string;
    model: string;
    mobile: boolean;
    wow64: boolean;
    formFactors: string[];
};
export declare function main({ args, utils: { replaceGetter, replaceFunction, ObjectCached, ReflectCached }, }: ScriptInput<Args>): void;
export {};
