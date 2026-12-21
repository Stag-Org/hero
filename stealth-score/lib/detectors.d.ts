import type Hero from '@stag-org/hero';
export type CheckStatus = 'pass' | 'warn' | 'fail' | 'na';
export interface ICheckResult {
    id: string;
    status: CheckStatus;
    detail?: unknown;
}
export interface IPatch {
    file: string;
    reason: string;
    find: string | RegExp;
    replace: string;
}
export interface IDetector {
    id: string;
    name: string;
    directory: string;
    entry: string;
    entryFile: string;
    informational?: boolean;
    osBoundChecks?: string[];
    reportsFailuresOnly?: boolean;
    patches: IPatch[];
    generatedFiles?: Record<string, string>;
    collector: {
        ready: string;
        collect: string;
        reportAfterMs: number;
        giveUpAfterMs: number;
    };
    toChecks(results: any): ICheckResult[];
    driveHero?(hero: Hero): Promise<void>;
}
export declare const detectors: IDetector[];
