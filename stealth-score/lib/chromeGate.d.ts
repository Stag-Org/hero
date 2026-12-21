import { IComparison } from './verdict';
export interface IRun {
    chromes: string[];
    comparisons: IComparison[];
    runErrors: string[];
    missingFiles: string[];
}
export interface IGateLine {
    key: string;
    added: string[];
    gone: string[];
    missing: boolean;
    missingBefore?: boolean;
}
export interface IGateResult {
    lines: IGateLine[];
    emptyCurrent: boolean;
    runErrors: number;
    missingFiles: string[];
    passed: boolean;
}
export declare function readRun(dir: string): IRun;
export declare function compareRuns(current: IRun, candidate: IRun): IGateResult;
export declare function gateSummary(current: IRun, candidate: IRun, result: IGateResult): string;
