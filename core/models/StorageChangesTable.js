"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
class StorageChangesTable extends SqliteTable_1.default {
    constructor(db) {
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
        this.changesByTabIdAndTime = {};
        this.hasLoadedCounts = false;
        this.defaultSortOrder = 'rowid ASC';
    }
    insert(
    // a cookie change can come from a request the browser has not tied to a tab yet
    tabId, frameId, 
    // a removed cookie has no key, and a cookie change may have no time
    entry) {
        this.queuePendingInsert([
            tabId,
            entry.securityOrigin,
            entry.type,
            entry.action,
            entry.key,
            entry.value,
            TypeSerializer_1.default.stringify(entry.meta),
            entry.timestamp,
        ]);
        this.trackChangeTime(tabId, entry.timestamp);
    }
    findChange(tabId, filter, order = 'first') {
        const pending = this.findPendingRecords(row => row[0] === tabId &&
            row[1] === filter.securityOrigin &&
            row[2] === filter.type &&
            row[3] === filter.action &&
            (row[4] ?? null) === (filter.key ?? null)).at(order === 'latest' ? -1 : 0);
        if (order === 'latest' && pending)
            return pending;
        const stored = this.db
            .prepare(`select * from ${this.tableName}
                where tabId = ? and securityOrigin = :securityOrigin
                    and type = :type and action = :action and key IS :key
                order by rowid ${order === 'latest' ? 'desc' : 'asc'} limit 1`)
            .get(tabId, { ...filter, key: filter.key ?? null });
        return (stored ?? pending);
    }
    withTimeInRange(tabId, startTime, endTime) {
        return (this.db
            .prepare(`select * from ${this.tableName} where tabId = ? and timestamp >= ? and timestamp <= ?`)
            .all(tabId, startTime, endTime));
    }
    getChangesByTabIdAndTime() {
        if (!this.hasLoadedCounts) {
            this.hasLoadedCounts = true;
            const timestamps = (this.db.prepare(`select timestamp, tabId from ${this.tableName}`).all());
            for (const { timestamp, tabId } of timestamps) {
                this.trackChangeTime(tabId, timestamp);
            }
        }
        const times = Object.values(this.changesByTabIdAndTime);
        times.sort((a, b) => a.timestamp - b.timestamp);
        return times;
    }
    trackChangeTime(tabId, timestamp) {
        this.hasLoadedCounts = true;
        // a change with no tab or time can't be placed on a tab's timeline
        if (typeof tabId !== 'number' || typeof timestamp !== 'number')
            return;
        const key = `${tabId}_${timestamp}`;
        this.changesByTabIdAndTime[key] ??= { tabId, timestamp, count: 0 };
        this.changesByTabIdAndTime[key].count += 1;
    }
}
exports.default = StorageChangesTable;
//# sourceMappingURL=StorageChangesTable.js.map