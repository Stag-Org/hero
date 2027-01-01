import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import { IChallengeResult } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
/**
 * Challenge pages (interstitials and widgets) a tab ran into: one row when one is detected, and one when it ends.
 */
export default class ChallengesTable extends SqliteTable<IChallengeRecord> {
    constructor(db: SqliteDatabase);
    insertDetected(tabId: number, challenge: {
        vendor: string;
        kind: string;
        url: string;
        frameId?: number;
    }, commandId: number | undefined, timestamp: number): void;
    insertResolved(tabId: number, result: IChallengeResult, frameId: number | undefined, commandId: number | undefined, timestamp: number): void;
}
export interface IChallengeRecord {
    tabId: number;
    event: 'detected' | 'resolved';
    vendor: string;
    kind: string;
    url: string;
    frameId: number;
    outcome: string;
    durationMs: number;
    didClick: number;
    handledBy: string;
    commandId: number;
    timestamp: number;
}
