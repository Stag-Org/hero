import { ICheckResult, IDetector } from './detectors';
export interface IBaselineEntry {
    check: string;
    issue?: number;
    profiles?: string[];
    mayPass?: boolean;
    why?: string;
}
export interface IComparison {
    detector: string;
    profile: string;
    newFailures: string[];
    knownFailures: {
        check: string;
        issue?: number;
    }[];
    fixed: {
        check: string;
        issue?: number;
    }[];
    missing: string[];
    osBound: string[];
    failingForBoth: string[];
    checks: number;
    informational: boolean;
}
/**
 * A check counts against Hero only when Hero does worse than the control (warn or fail where the control passes,
 * fail where it warns). A check the control never reported counts as passed by it. A check Hero has no result for
 * ('na', or left out) is missing, not passed (#221).
 */
export declare function compare(detector: Pick<IDetector, 'id' | 'osBoundChecks' | 'informational' | 'reportsFailuresOnly'>, profile: {
    id: string;
    matchesHost: boolean;
}, heroChecks: ICheckResult[], controlChecks: ICheckResult[], baseline: IBaselineEntry[]): IComparison;
/**
 * One line per detector and profile for the public log: counts, plus the ids of new failures and of fixed baseline
 * entries (those need a change in this repository either way). Known failures are listed by count only.
 */
export declare function publicSummary(comparisons: IComparison[]): string;
