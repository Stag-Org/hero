import Log from '@stag-org/commons/lib/Logger';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import * as Database from 'better-sqlite3';
import { Database as SqliteDatabase, Transaction } from 'better-sqlite3';
import env from '../env';
import AwaitedEventsTable from '../models/AwaitedEventsTable';
import ChallengesTable from '../models/ChallengesTable';
import CommandsTable from '../models/CommandsTable';
import DetachedElementsTable from '../models/DetachedElementsTable';
import DetachedResourcesTable from '../models/DetachedResourcesTable';
import DevtoolsMessagesTable from '../models/DevtoolsMessagesTable';
import DomChangesTable from '../models/DomChangesTable';
import FlowCommandsTable from '../models/FlowCommandsTable';
import FlowHandlersTable from '../models/FlowHandlersTable';
import FocusEventsTable from '../models/FocusEventsTable';
import FrameNavigationsTable from '../models/FrameNavigationsTable';
import FramesTable from '../models/FramesTable';
import InteractionStepsTable from '../models/InteractionStepsTable';
import MouseEventsTable from '../models/MouseEventsTable';
import OutputTable from '../models/OutputTable';
import PageLogsTable from '../models/PageLogsTable';
import ResourcesTable from '../models/ResourcesTable';
import ResourceStatesTable from '../models/ResourceStatesTable';
import ScreenshotsTable from '../models/ScreenshotsTable';
import ScrollEventsTable from '../models/ScrollEventsTable';
import SessionLogsTable from '../models/SessionLogsTable';
import SessionTable from '../models/SessionTable';
import SnippetsTable from '../models/SnippetsTable';
import SocketsTable from '../models/SocketsTable';
import StorageChangesTable from '../models/StorageChangesTable';
import TabsTable from '../models/TabsTable';
import WebsocketMessagesTable from '../models/WebsocketMessagesTable';

const { log } = Log(module);

interface IDbOptions {
  readonly?: boolean;
  fileMustExist?: boolean;
}

export default class SessionDb {
  public get readonly(): boolean {
    return this.db?.readonly ?? false;
  }

  public get isOpen(): boolean {
    return this.db?.open ?? false;
  }

  public readonly path: string;

  // the tables are set in attach(), which the constructor calls
  public commands!: CommandsTable;
  public frames!: FramesTable;
  public frameNavigations!: FrameNavigationsTable;
  public sockets!: SocketsTable;
  public resources!: ResourcesTable;
  public resourceStates!: ResourceStatesTable;
  public websocketMessages!: WebsocketMessagesTable;
  public domChanges!: DomChangesTable;
  public detachedElements!: DetachedElementsTable;
  public detachedResources!: DetachedResourcesTable;
  public snippets!: SnippetsTable;
  public challenges!: ChallengesTable;
  public interactions!: InteractionStepsTable;
  public flowHandlers!: FlowHandlersTable;
  public flowCommands!: FlowCommandsTable;
  public pageLogs!: PageLogsTable;
  public sessionLogs!: SessionLogsTable;
  public session!: SessionTable;
  public mouseEvents!: MouseEventsTable;
  public focusEvents!: FocusEventsTable;
  public scrollEvents!: ScrollEventsTable;
  public storageChanges!: StorageChangesTable;
  public screenshots!: ScreenshotsTable;
  public devtoolsMessages!: DevtoolsMessagesTable;
  public awaitedEvents!: AwaitedEventsTable;
  public tabs!: TabsTable;
  public output!: OutputTable;
  public readonly sessionId: string;

  private batchInsert?: Transaction;
  private readonly saveInterval?: NodeJS.Timeout;

  private db: SqliteDatabase | null;
  private readonly tables: SqliteTable<any>[] = [];

  constructor(sessionId: string, path: string, dbOptions: IDbOptions = {}) {
    const { readonly = false, fileMustExist = false } = dbOptions;
    this.sessionId = sessionId;
    this.path = path;
    const db = new Database(this.path, { readonly, fileMustExist });
    this.db = db;
    if (env.enableSqliteWal && !dbOptions.readonly) {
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
          } catch (error) {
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

  public getCollectedAssetNames(): { resources: string[]; elements: string[]; snippets: string[] } {
    const snippets = new Set<string>();
    for (const snippet of this.snippets.all()) {
      snippets.add(snippet.name);
    }
    const resources = new Set<string>();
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

  public close(): void {
    clearInterval(this.saveInterval);
    if (!this.db) return;

    if (this.db.open) {
      this.flush();
    }

    if (env.enableSqliteWal) {
      // use delete to clean up wal files since we might move this around
      this.db.pragma('journal_mode = DELETE');
    }

    this.db.close();
    this.db = null;
  }

  public recycle(): void {
    this.close();
    // the insert transaction belongs to the closed writer: a reader has nothing to flush (#201)
    this.batchInsert = undefined;

    const db = new Database(this.path, { readonly: true });
    this.db = db;
    this.attach(db);
  }

  public flush(): void {
    if (this.batchInsert) {
      try {
        this.batchInsert.immediate();
      } catch (error) {
        if (
          String(error).match(/attempt to write a readonly database/) ||
          String(error).match(/database is locked/)
        ) {
          clearInterval(this.saveInterval);
        }
        throw error;
      }
    }
  }

  private attach(db: SqliteDatabase): void {
    this.commands = new CommandsTable(db);
    this.tabs = new TabsTable(db);
    this.frames = new FramesTable(db);
    this.frameNavigations = new FrameNavigationsTable(db);
    this.sockets = new SocketsTable(db);
    this.resources = new ResourcesTable(db);
    this.resourceStates = new ResourceStatesTable(db);
    this.websocketMessages = new WebsocketMessagesTable(db);
    this.domChanges = new DomChangesTable(db);
    this.detachedElements = new DetachedElementsTable(db);
    this.detachedResources = new DetachedResourcesTable(db);
    this.snippets = new SnippetsTable(db);
    this.challenges = new ChallengesTable(db);
    this.flowHandlers = new FlowHandlersTable(db);
    this.flowCommands = new FlowCommandsTable(db);
    this.pageLogs = new PageLogsTable(db);
    this.session = new SessionTable(db);
    this.interactions = new InteractionStepsTable(db);
    this.mouseEvents = new MouseEventsTable(db);
    this.focusEvents = new FocusEventsTable(db);
    this.scrollEvents = new ScrollEventsTable(db);
    this.sessionLogs = new SessionLogsTable(db);
    this.screenshots = new ScreenshotsTable(db);
    this.storageChanges = new StorageChangesTable(db);
    this.devtoolsMessages = new DevtoolsMessagesTable(db);
    this.awaitedEvents = new AwaitedEventsTable(db);
    this.output = new OutputTable(db);

    this.tables.push(
      this.commands,
      this.tabs,
      this.frames,
      this.frameNavigations,
      this.sockets,
      this.resources,
      this.resourceStates,
      this.websocketMessages,
      this.domChanges,
      this.detachedElements,
      this.detachedResources,
      this.snippets,
      this.challenges,
      this.flowHandlers,
      this.flowCommands,
      this.pageLogs,
      this.session,
      this.interactions,
      this.mouseEvents,
      this.focusEvents,
      this.scrollEvents,
      this.sessionLogs,
      this.devtoolsMessages,
      this.screenshots,
      this.storageChanges,
      this.awaitedEvents,
      this.output,
    );
  }
}
