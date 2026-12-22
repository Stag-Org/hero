/**
 * A scraper runs many sessions. A detector that sees them together can tell a pool from people: the same fingerprint
 * again and again, a TLS or HTTP/2 fingerprint that changes between sessions of one claimed browser, or pages
 * requested faster than people read them. This reads one DoubleAgent over-time run ("popular" pick type).
 */
export interface IPoolReport {
    chrome?: string;
    sessions: number;
    fingerprints: {
        collected: number;
        distinct: number;
        largestShare: number;
        doubleAgentScore: number;
    };
    tls: {
        collected: number;
        distinctJa4: number;
    };
    http2: {
        collected: number;
        distinctAkamai: number;
    };
    pacing: {
        minutes: number;
        pagesPerMinute: number;
        shortestPageGapMs: number;
    };
}
export declare function analyzePool(dataDir: string): IPoolReport;
