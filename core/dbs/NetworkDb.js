"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Database = require("better-sqlite3");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const env_1 = __importDefault(require("../env"));
const CertificatesTable_1 = __importDefault(require("../models/CertificatesTable"));
const { log } = (0, Logger_1.default)(module);
class NetworkDb {
    constructor(databaseDir) {
        this.databaseDir = databaseDir;
        this.tables = [];
        try {
            fs.mkdirSync(databaseDir, { recursive: true });
        }
        catch { }
        this.db = new Database(Path.join(databaseDir, 'network.db'));
        this.certificates = new CertificatesTable_1.default(this.db);
        this.saveInterval = setInterval(this.flush.bind(this), 5e3).unref();
        if (env_1.default.enableSqliteWal) {
            this.db.unsafeMode(false);
            this.db.pragma('journal_mode = WAL');
            this.db.pragma('synchronous = NORMAL');
        }
        this.tables = [this.certificates];
        this.batchInsert = this.db.transaction(() => {
            for (const table of this.tables) {
                try {
                    table.runPendingInserts();
                }
                catch (error) {
                    if (String(error).match(/attempt to write a readonly database/) ||
                        String(error).match(/database is locked/)) {
                        clearInterval(this.saveInterval);
                        this.db = null;
                    }
                    log.error('NetworkDb.flushError', {
                        sessionId: null,
                        error,
                        table: table.tableName,
                    });
                }
            }
        });
    }
    close() {
        if (this.db) {
            clearInterval(this.saveInterval);
            this.flush();
            if (env_1.default.enableSqliteWal)
                this.db.pragma('wal_checkpoint(TRUNCATE)');
            this.db.close();
        }
        this.db = null;
    }
    flush() {
        if (!this.db || this.db.readonly)
            return;
        this.batchInsert.immediate();
    }
}
exports.default = NetworkDb;
//# sourceMappingURL=NetworkDb.js.map