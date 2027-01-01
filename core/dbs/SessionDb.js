"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const env_1 = __importDefault(require("../env"));
const AwaitedEventsTable_1 = __importDefault(require("../models/AwaitedEventsTable"));
const ChallengesTable_1 = __importDefault(require("../models/ChallengesTable"));
const CommandsTable_1 = __importDefault(require("../models/CommandsTable"));
const DetachedElementsTable_1 = __importDefault(require("../models/DetachedElementsTable"));
const DetachedResourcesTable_1 = __importDefault(require("../models/DetachedResourcesTable"));
const DevtoolsMessagesTable_1 = __importDefault(require("../models/DevtoolsMessagesTable"));
const DomChangesTable_1 = __importDefault(require("../models/DomChangesTable"));
const FlowCommandsTable_1 = __importDefault(require("../models/FlowCommandsTable"));
const FlowHandlersTable_1 = __importDefault(require("../models/FlowHandlersTable"));
const FocusEventsTable_1 = __importDefault(require("../models/FocusEventsTable"));
const FrameNavigationsTable_1 = __importDefault(require("../models/FrameNavigationsTable"));
const FramesTable_1 = __importDefault(require("../models/FramesTable"));
const InteractionStepsTable_1 = __importDefault(require("../models/InteractionStepsTable"));
const MouseEventsTable_1 = __importDefault(require("../models/MouseEventsTable"));
const OutputTable_1 = __importDefault(require("../models/OutputTable"));
const PageLogsTable_1 = __importDefault(require("../models/PageLogsTable"));
const ResourcesTable_1 = __importDefault(require("../models/ResourcesTable"));
const ResourceStatesTable_1 = __importDefault(require("../models/ResourceStatesTable"));
const ScreenshotsTable_1 = __importDefault(require("../models/ScreenshotsTable"));
const ScrollEventsTable_1 = __importDefault(require("../models/ScrollEventsTable"));
const SessionLogsTable_1 = __importDefault(require("../models/SessionLogsTable"));
const SessionTable_1 = __importDefault(require("../models/SessionTable"));
const SnippetsTable_1 = __importDefault(require("../models/SnippetsTable"));
const SocketsTable_1 = __importDefault(require("../models/SocketsTable"));
const StorageChangesTable_1 = __importDefault(require("../models/StorageChangesTable"));
const TabsTable_1 = __importDefault(require("../models/TabsTable"));
const WebsocketMessagesTable_1 = __importDefault(require("../models/WebsocketMessagesTable"));
const { log } = (0, Logger_1.default)(module);
class SessionDb {
    get readonly() {
        return this.db?.readonly ?? false;
    }
    get isOpen() {
        return this.db?.open ?? false;
    }
    constructor(sessionId, path, dbOptions = {}) {
        this.tables = [];
        const { readonly = false, fileMustExist = false } = dbOptions;
        this.sessionId = sessionId;
        this.path = path;
        const db = new better_sqlite3_1.default(this.path, { readonly, fileMustExist });
        this.db = db;
        if (env_1.default.enableSqliteWal && !dbOptions.readonly) {
            db.unsafeMode(false);
            db.pragma('journal_mode = WAL');
            db.pragma('synchronous = NORMAL');
        }
        if (!readonly) {
            this.saveInterval = setInterval(this.flush.bind(this), 5e3).unref();
        }
        this.attach(db);
        if (!readonly) {
            this.batchInsert = db.transaction(() => {
                for (const table of this.tables) {
                    try {
                        table.runPendingInserts();
                    }
                    catch (error) {
                        if (String(error).match('attempt to write a readonly database')) {
                            clearInterval(this.saveInterval);
                            this.db = null;
                        }
                        log.error('SessionDb.flushError', {
                            sessionId: this.sessionId,
                            error: String(error),
                            table: table.tableName,
                        });
                    }
                }
            });
        }
    }
    getCollectedAssetNames() {
        const snippets = new Set();
        for (const snippet of this.snippets.all()) {
            snippets.add(snippet.name);
        }
        const resources = new Set();
        for (const resource of this.detachedResources.all()) {
            resources.add(resource.name);
        }
        const elementNames = this.detachedElements.allNames();
        return {
            snippets: [...snippets],
            resources: [...resources],
            elements: [...elementNames],
        };
    }
    close() {
        clearInterval(this.saveInterval);
        if (!this.db)
            return;
        if (this.db.open) {
            this.flush();
        }
        if (env_1.default.enableSqliteWal) {
            // use delete to clean up wal files since we might move this around
            this.db.pragma('journal_mode = DELETE');
        }
        this.db.close();
        this.db = null;
    }
    recycle() {
        this.close();
        // the insert transaction belongs to the closed writer: a reader has nothing to flush (#201)
        this.batchInsert = undefined;
        const db = new better_sqlite3_1.default(this.path, { readonly: true });
        this.db = db;
        this.attach(db);
    }
    flush() {
        if (this.batchInsert) {
            try {
                this.batchInsert.immediate();
            }
            catch (error) {
                if (String(error).match(/attempt to write a readonly database/) ||
                    String(error).match(/database is locked/)) {
                    clearInterval(this.saveInterval);
                }
                throw error;
            }
        }
    }
    attach(db) {
        this.commands = new CommandsTable_1.default(db);
        this.tabs = new TabsTable_1.default(db);
        this.frames = new FramesTable_1.default(db);
        this.frameNavigations = new FrameNavigationsTable_1.default(db);
        this.sockets = new SocketsTable_1.default(db);
        this.resources = new ResourcesTable_1.default(db);
        this.resourceStates = new ResourceStatesTable_1.default(db);
        this.websocketMessages = new WebsocketMessagesTable_1.default(db);
        this.domChanges = new DomChangesTable_1.default(db);
        this.detachedElements = new DetachedElementsTable_1.default(db);
        this.detachedResources = new DetachedResourcesTable_1.default(db);
        this.snippets = new SnippetsTable_1.default(db);
        this.challenges = new ChallengesTable_1.default(db);
        this.flowHandlers = new FlowHandlersTable_1.default(db);
        this.flowCommands = new FlowCommandsTable_1.default(db);
        this.pageLogs = new PageLogsTable_1.default(db);
        this.session = new SessionTable_1.default(db);
        this.interactions = new InteractionStepsTable_1.default(db);
        this.mouseEvents = new MouseEventsTable_1.default(db);
        this.focusEvents = new FocusEventsTable_1.default(db);
        this.scrollEvents = new ScrollEventsTable_1.default(db);
        this.sessionLogs = new SessionLogsTable_1.default(db);
        this.screenshots = new ScreenshotsTable_1.default(db);
        this.storageChanges = new StorageChangesTable_1.default(db);
        this.devtoolsMessages = new DevtoolsMessagesTable_1.default(db);
        this.awaitedEvents = new AwaitedEventsTable_1.default(db);
        this.output = new OutputTable_1.default(db);
        this.tables.push(this.commands, this.tabs, this.frames, this.frameNavigations, this.sockets, this.resources, this.resourceStates, this.websocketMessages, this.domChanges, this.detachedElements, this.detachedResources, this.snippets, this.challenges, this.flowHandlers, this.flowCommands, this.pageLogs, this.session, this.interactions, this.mouseEvents, this.focusEvents, this.scrollEvents, this.sessionLogs, this.devtoolsMessages, this.screenshots, this.storageChanges, this.awaitedEvents, this.output);
    }
}
exports.default = SessionDb;
//# sourceMappingURL=SessionDb.js.map