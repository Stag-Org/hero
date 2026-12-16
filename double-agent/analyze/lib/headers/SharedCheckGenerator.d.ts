import IHeaderDataPage from '@double-agent/collect/interfaces/IHeaderDataPage';
import BaseCheck from '../checks/BaseCheck';
export default class SharedCheckGenerator {
    readonly userAgentId: string;
    readonly data: IHeaderDataPage[];
    constructor(userAgentId: string, data: IHeaderDataPage[]);
    createDefaultValueChecks(): BaseCheck[];
    createHeaderCaseChecks(...includeHeaders: string[]): BaseCheck[];
    createHeaderOrderChecks(...excludeHeaders: string[]): BaseCheck[];
}
/**
 * For each key, the keys seen before it and after it in any of the arrays. The result doesn't depend on the order of
 * the arrays: requests of one group (eg cross-site images over HTTP/2) arrive in a different order on each visit, and
 * merging them in arrival order made the same set of header orders give a different check signature.
 */
export declare function extractOrderIndexMapFromArrays(arrays: string[][]): {
    [key: string]: [string[], string[]];
};
