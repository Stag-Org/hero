"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
class CertificatesTable extends SqliteTable_1.default {
    constructor(db) {
        super(db, 'CertificatesV3', [
            ['host', 'TEXT', 'NOT NULL PRIMARY KEY'],
            ['key', 'BLOB'],
            ['pem', 'BLOB'],
            ['expireDate', 'INTEGER'],
        ], true);
        this.pemByHost = new Map();
        this.getQuery = db.prepare(`select * from ${this.tableName} where host = ? limit 1`);
    }
    save(record) {
        const { host, key, pem, expireDate } = record;
        this.pemByHost.set(host, record);
        this.queuePendingInsert([host, key, pem, expireDate]);
    }
    get(host) {
        const cached = this.pemByHost.get(host);
        if (cached)
            return cached;
        const record = this.getQuery.get(host);
        if (!record) {
            return null;
        }
        const millisUntilExpire = record.expireDate - Date.now();
        if (millisUntilExpire < 60 * 60e3) {
            return null;
        }
        this.pemByHost.set(host, record);
        return record;
    }
}
exports.default = CertificatesTable;
//# sourceMappingURL=CertificatesTable.js.map