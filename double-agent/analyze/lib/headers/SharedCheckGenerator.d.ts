import IHeaderDataPage from '@double-agent/collect/interfaces/IHeaderDataPage';
import BaseCheck from '../checks/BaseCheck';
export default class SharedCheckGenerator {
    readonly userAgentId: string;
    readonly data: IHeaderDataPage[];
    constructor(userAgentId: string, data: IHeaderDataPage[]);
    createDefaultValueChecks(): BaseCheck[];
    createHeaderCaseChecks(...includeHeaders: string[]): BaseCheck[];
    /**
     * A case check for every header, including ones outside the official list (eg priority, or x-forwarded-for added by
     * a proxy), so a header the reference browsers don't send can be flagged (see headerExtraCheckKey). Only for plugins
     * whose pages don't make up header names (http-xhr does).
     */
    createAllHeaderCaseChecks(): BaseCheck[];
    private createCaseChecks;
    createHeaderOrderChecks(...excludeHeaders: string[]): BaseCheck[];
}
/**
 * For runProbes' extraCheckKey: a header is "extra" when no reference request of the same protocol and method sent it.
 */
export declare function headerExtraCheckKey(check: BaseCheck): string | undefined;
/**
 * For each key, the keys seen before it and after it in any of the arrays. The result doesn't depend on the order of
 * the arrays: requests of one group (eg cross-site images over HTTP/2) arrive in a different order on each visit, and
 * merging them in arrival order made the same set of header orders give a different check signature.
 */
export declare function extractOrderIndexMapFromArrays(arrays: string[][]): {
    [key: string]: [string[], string[]];
};
