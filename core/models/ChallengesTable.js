"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
/**
 * Challenge pages (interstitials and widgets) a tab ran into: one row when one is detected, and one when it ends.
 */
class ChallengesTable extends SqliteTable_1.default {
    constructor(db) {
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
    insertDetected(tabId, challenge, commandId, timestamp) {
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
    insertResolved(tabId, result, frameId, commandId, timestamp) {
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
exports.default = ChallengesTable;
//# sourceMappingURL=ChallengesTable.js.map