import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import { IDomStorageEvents } from '@stag-org/unblocked-agent/lib/DomStorageTracker';

export default class StorageChangesTable extends SqliteTable<IStorageChangesEntry> {
  private changesByTabIdAndTime: {
    [tabId_timestamp: string]: { tabId: number; timestamp: number; count: number };
  } = {};

  private hasLoadedCounts = false;

  constructor(db: SqliteDatabase) {
    super(db, 'StorageChanges', [
      ['tabId', 'INTEGER'],
      ['securityOrigin', 'TEXT'],
      ['type', 'TEXT'],
      ['action', 'TEXT'],
      ['key', 'TEXT'],
      ['value', 'TEXT'],
      ['meta', 'TEXT'],
      ['timestamp', 'INTEGER'],
    ]);
    this.defaultSortOrder = 'rowid ASC';
  }

  public insert(
    // a cookie change can come from a request the browser has not tied to a tab yet
    tabId: number | null | undefined,
    frameId: number | undefined,
    // a removed cookie has no key, and a cookie change may have no time
    entry: Omit<IDomStorageEvents['dom-storage-updated'], 'key' | 'timestamp'> & {
      key?: string;
      timestamp?: number;
      type: IStorageChangesEntry['type'];
    },
  ): void {
    this.queuePendingInsert([
      tabId,
      entry.securityOrigin,
      entry.type,
      entry.action,
      entry.key,
      entry.value,
      TypeSerializer.stringify(entry.meta),
      entry.timestamp,
    ]);
    this.trackChangeTime(tabId, entry.timestamp);
  }

  public findChange(
    tabId: number,
    filter: Omit<IStorageChangesEntry, 'tabId' | 'timestamp' | 'value' | 'meta'>,
    order: 'first' | 'latest' = 'first',
  ): IStorageChangesEntry {
    const pending = this.findPendingRecords(
      row =>
        row[0] === tabId &&
        row[1] === filter.securityOrigin &&
        row[2] === filter.type &&
        row[3] === filter.action &&
        (row[4] ?? null) === (filter.key ?? null),
    ).at(order === 'latest' ? -1 : 0);
    if (order === 'latest' && pending) return pending;
    const stored = this.db
      .prepare(
        `select * from ${this.tableName}
                where tabId = ? and securityOrigin = :securityOrigin
                    and type = :type and action = :action and key IS :key
                order by rowid ${order === 'latest' ? 'desc' : 'asc'} limit 1`,
      )
      .get(tabId, { ...filter, key: filter.key ?? null });
    return (stored ?? pending) as IStorageChangesEntry;
  }

  public withTimeInRange(
    tabId: number,
    startTime: number,
    endTime: number,
  ): IStorageChangesEntry[] {
    return <any[]>(
      this.db
        .prepare(
          `select * from ${this.tableName} where tabId = ? and timestamp >= ? and timestamp <= ?`,
        )
        .all(tabId, startTime, endTime)
    );
  }

  public getChangesByTabIdAndTime(): { tabId: number; timestamp: number; count: number }[] {
    if (!this.hasLoadedCounts) {
      this.hasLoadedCounts = true;
      const timestamps = <any[]>(
        this.db.prepare(`select timestamp, tabId from ${this.tableName}`).all()
      );
      for (const { timestamp, tabId } of timestamps) {
        this.trackChangeTime(tabId, timestamp);
      }
    }
    const times = Object.values(this.changesByTabIdAndTime);
    times.sort((a, b) => a.timestamp - b.timestamp);
    return times;
  }

  private trackChangeTime(tabId: number | null | undefined, timestamp: number | undefined): void {
    this.hasLoadedCounts = true;
    // a change with no tab or time can't be placed on a tab's timeline
    if (typeof tabId !== 'number' || typeof timestamp !== 'number') return;
    const key = `${tabId}_${timestamp}`;
    this.changesByTabIdAndTime[key] ??= { tabId, timestamp, count: 0 };
    this.changesByTabIdAndTime[key].count += 1;
  }
}

export interface IStorageChangesEntry {
  type: 'cookie' | IDomStorageEvents['dom-storage-updated']['type'];
  action: IDomStorageEvents['dom-storage-updated']['action'];
  securityOrigin: string;
  tabId: number;
  timestamp: number;
  key: string;
  value: string;
  meta: string;
}
