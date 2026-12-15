import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import { IChallengeResult } from '@stag-org/unblocked-specification/agent/browser/IChallenge';

/**
 * Challenge pages (interstitials and widgets) a tab ran into: one row when one is detected, and one when it ends.
 */
export default class ChallengesTable extends SqliteTable<IChallengeRecord> {
  constructor(db: SqliteDatabase) {
    super(db, 'Challenges', [
      ['tabId', 'INTEGER'],
      ['event', 'TEXT'],
      ['vendor', 'TEXT'],
      ['kind', 'TEXT'],
      ['url', 'TEXT'],
      ['frameId', 'INTEGER'],
      ['outcome', 'TEXT'],
      ['durationMs', 'INTEGER'],
      ['didClick', 'INTEGER'],
      ['handledBy', 'TEXT'],
      ['commandId', 'INTEGER'],
      ['timestamp', 'DATETIME'],
    ]);
  }

  public insertDetected(
    tabId: number,
    challenge: { vendor: string; kind: string; url: string; frameId?: number },
    commandId: number | undefined,
    timestamp: number,
  ): void {
    this.queuePendingInsert([
      tabId,
      'detected',
      challenge.vendor,
      challenge.kind,
      challenge.url,
      challenge.frameId,
      null,
      null,
      null,
      null,
      commandId,
      timestamp,
    ]);
  }

  public insertResolved(
    tabId: number,
    result: IChallengeResult,
    frameId: number | undefined,
    commandId: number | undefined,
    timestamp: number,
  ): void {
    this.queuePendingInsert([
      tabId,
      'resolved',
      result.vendor,
      result.kind,
      result.url,
      frameId,
      result.outcome,
      result.durationMs,
      result.didClick ? 1 : 0,
      result.handledBy,
      commandId,
      timestamp,
    ]);
  }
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
