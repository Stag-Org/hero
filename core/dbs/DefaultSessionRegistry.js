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
const fileUtils_1 = require("@stag-org/commons/lib/fileUtils");
const utils_1 = require("@stag-org/commons/lib/utils");
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const SessionDb_1 = __importDefault(require("./SessionDb"));
const SessionIds_1 = require("../lib/SessionIds");
class DefaultSessionRegistry {
    constructor(defaultDir) {
        this.defaultDir = defaultDir;
        // keyed by the resolved path of each database: one session id can have a database in more than one directory
        this.byPath = {};
        if (!Fs.existsSync(this.defaultDir))
            Fs.mkdirSync(this.defaultDir, { recursive: true });
        (0, utils_1.bindFunctions)(this);
    }
    create(sessionId, customPath) {
        const dbPath = this.resolvePath(sessionId, customPath);
        const previous = this.byPath[dbPath];
        if (previous) {
            if (!previous.db.readonly || previous.connections > 1)
                throw new Error('Recording is still in use');
            previous.db.close();
            delete this.byPath[dbPath];
        }
        const db = new SessionDb_1.default(sessionId, dbPath);
        // An authorized caller can reopen a recording to read its collected assets.
        if (db.session.get())
            db.commands.loadHistory();
        this.byPath[dbPath] = { db, connections: 1 };
        return db;
    }
    async ids() {
        if (!(await (0, fileUtils_1.existsAsync)(this.defaultDir)))
            return [];
        const sessionIds = [];
        for (const dbName of await Fs.promises.readdir(this.defaultDir)) {
            if (!dbName.endsWith('.db'))
                continue;
            const sessionId = dbName.slice(0, -3);
            sessionIds.push(sessionId);
        }
        return sessionIds;
    }
    async get(sessionId, customPath) {
        if (sessionId.endsWith('.db'))
            sessionId = sessionId.slice(0, -3);
        const dbPath = this.resolvePath(sessionId, customPath);
        const entry = this.byPath[dbPath];
        if (!entry?.db?.isOpen || entry?.connections === 0) {
            this.byPath[dbPath] = {
                db: new SessionDb_1.default(sessionId, dbPath, {
                    readonly: true,
                    fileMustExist: true,
                }),
                connections: 1,
            };
        }
        return this.byPath[dbPath]?.db;
    }
    async retain(sessionId, customPath) {
        if (sessionId.endsWith('.db'))
            sessionId = sessionId.slice(0, -3);
        const entry = this.byPath[this.resolvePath(sessionId, customPath)];
        if (!entry?.db?.isOpen) {
            return this.get(sessionId, customPath);
        }
        entry.connections += 1;
        return entry.db;
    }
    async release(db) {
        const entry = this.byPath[this.resolvePath(db.sessionId, db.path)];
        if (!entry || entry.db !== db)
            return;
        if (!db.readonly) {
            if (entry.connections > 1)
                entry.connections -= 1;
            return;
        }
        await this.close(db.sessionId, false, db.path);
    }
    async close(sessionId, isDeleteRequested, customPath) {
        if (sessionId.endsWith('.db'))
            sessionId = sessionId.slice(0, -3);
        const dbPath = this.resolvePath(sessionId, customPath);
        const entry = this.byPath[dbPath];
        if (!entry)
            return;
        entry.connections -= 1;
        entry.deleteRequested ||= isDeleteRequested;
        if (entry.connections < 1) {
            delete this.byPath[dbPath];
            entry.db.close();
            if (entry.deleteRequested) {
                try {
                    Fs.rmSync(entry.db.path);
                }
                catch { }
            }
        }
        else if (!entry.db?.readonly) {
            entry.db.recycle();
        }
    }
    async shutdown() {
        for (const [key, value] of Object.entries(this.byPath)) {
            value.db.close();
            if (value.deleteRequested) {
                try {
                    await Fs.promises.rm(value.db.path);
                }
                catch { }
            }
            delete this.byPath[key];
        }
        return Promise.resolve();
    }
    async store(sessionId, db) {
        await Fs.promises.writeFile(this.resolvePath(sessionId), db);
        return this.get(sessionId);
    }
    resolvePath(sessionId, customPath) {
        (0, SessionIds_1.assertValidSessionId)(sessionId);
        return Path.resolve(customPath ?? Path.join(this.defaultDir, `${sessionId}.db`));
    }
}
exports.default = DefaultSessionRegistry;
//# sourceMappingURL=DefaultSessionRegistry.js.map