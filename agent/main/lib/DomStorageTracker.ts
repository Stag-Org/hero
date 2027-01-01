import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import IDomStorage, {
  IDomStorageForOrigin,
} from '@stag-org/unblocked-specification/agent/browser/IDomStorage';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import { IIndexedDB } from '@stag-org/unblocked-specification/agent/browser/IIndexedDB';
import Protocol from 'devtools-protocol';
import DevtoolsSession from './DevtoolsSession';
import NetworkManager from './NetworkManager';
import Page from './Page';
import DomStorageItemAddedEvent = Protocol.DOMStorage.DomStorageItemAddedEvent;
import DomStorageItemRemovedEvent = Protocol.DOMStorage.DomStorageItemRemovedEvent;
import DomStorageItemsClearedEvent = Protocol.DOMStorage.DomStorageItemsClearedEvent;
import DomStorageItemUpdatedEvent = Protocol.DOMStorage.DomStorageItemUpdatedEvent;
import KeyPath = Protocol.IndexedDB.KeyPath;
import IndexedDBContentUpdatedEvent = Protocol.Storage.IndexedDBContentUpdatedEvent;
import IndexedDBListUpdatedEvent = Protocol.Storage.IndexedDBListUpdatedEvent;

export interface IDomStorageEvents {
  'dom-storage-updated': {
    type: 'localStorage' | 'sessionStorage' | 'indexedDB';
    securityOrigin: string;
    action: 'add' | 'update' | 'remove';
    timestamp: number;
    key: string;
    // null for an indexedDB change (the database is in meta)
    value?: string | null;
    meta?: any;
  };
}

export default class DomStorageTracker extends TypedEventEmitter<IDomStorageEvents> {
  public readonly storageByOrigin: {
    [origin: string]: IDomStorageForOrigin;
  };

  public isEnabled = false;

  protected readonly logger: IBoundLog;

  private readonly events = new EventSubscriber();
  private readonly devtoolsSession: DevtoolsSession;
  private readonly page: Page;
  private readonly networkManager: NetworkManager;
  private processingPromise = Promise.resolve();
  private queuedUpdates = new Set<string>();

  private trackedOrigins = new Set<string>();

  constructor(
    page: Page,
    storageByOrigin: IDomStorage | undefined,
    networkManager: NetworkManager,
    logger: IBoundLog,
    isEnabled: boolean,
    session?: DevtoolsSession,
  ) {
    super();
    this.isEnabled = isEnabled;
    this.page = page;
    session ??= page.devtoolsSession;
    this.devtoolsSession = session;
    this.networkManager = networkManager;
    this.storageByOrigin = storageByOrigin ?? {};
    this.logger = logger.createChild(module);

    this.onDomStorageAdded = this.onDomStorageAdded.bind(this);

    if (session.listeners('DOMStorage.domStorageItemAdded').includes(this.onDomStorageAdded)) {
      return;
    }

    this.events.on(session, 'DOMStorage.domStorageItemAdded', this.onDomStorageAdded);
    this.events.on(
      session,
      'DOMStorage.domStorageItemRemoved',
      this.onDomStorageRemoved.bind(this),
    );
    this.events.on(
      session,
      'DOMStorage.domStorageItemUpdated',
      this.onDomStorageUpdated.bind(this),
    );
    this.events.on(
      session,
      'DOMStorage.domStorageItemsCleared',
      this.onDomStorageCleared.bind(this),
    );

    this.events.on(session, 'Storage.indexedDBListUpdated', this.onIndexedDBListUpdated.bind(this));
    this.events.on(
      session,
      'Storage.indexedDBContentUpdated',
      this.onIndexedDBContentUpdated.bind(this),
    );
  }

  public close(): void {
    this.events.close();
    this.cancelPendingEvents('DomStorageTracker closed');
  }

  public reset(): void {
    for (const key of Object.keys(this.storageByOrigin)) delete this.storageByOrigin[key];
    this.queuedUpdates = new Set();
    this.processingPromise = Promise.resolve();
    this.trackedOrigins.clear();
  }

  public async finalFlush(timeoutMs = 30e3): Promise<void> {
    this.events.close();
    await Promise.race([
      this.processingPromise,
      new Promise<void>(resolve => setTimeout(resolve, timeoutMs ?? 0)),
    ]);
  }

  public initialize(): Promise<void> {
    if (!this.isEnabled) return Promise.resolve();
    return Promise.all([
      this.devtoolsSession.send('DOMStorage.enable'),
      this.devtoolsSession.send('IndexedDB.enable'),
    ]).catch(err => err);
  }

  public isTracking(securityOrigin: string): boolean {
    return this.trackedOrigins.has(securityOrigin);
  }

  public track(securityOrigin: string): void {
    if (!this.isEnabled) return;
    if (!securityOrigin || securityOrigin === 'null' || this.trackedOrigins.has(securityOrigin))
      return;
    // just initialized if needed
    this.trackedOrigins.add(securityOrigin);
    this.storageForOrigin(securityOrigin);
    this.devtoolsSession
      .send('Storage.trackIndexedDBForOrigin', {
        origin: securityOrigin,
      })
      .catch(error => {
        if (error instanceof CanceledPromiseError) return;
        this.logger.info('Failed to watch Frame origin for storage changes', {
          securityOrigin,
          error,
        });
      });
  }

  public async getStorageByOrigin(): Promise<
    {
      frame?: IFrame;
      origin: string;
      databaseNames: string[];
      storageForOrigin: IDomStorageForOrigin;
    }[]
  > {
    const result: {
      frame?: IFrame;
      origin: string;
      databaseNames: string[];
      storageForOrigin: IDomStorageForOrigin;
    }[] = [];

    for (const origin of this.trackedOrigins) {
      const record: (typeof result)[number] = {
        origin,
        databaseNames: [],
        storageForOrigin:
          this.storageByOrigin[origin] ??
          <IDomStorageForOrigin>{
            localStorage: [],
            sessionStorage: [],
            indexedDB: [],
          },
      };
      record.databaseNames = record.storageForOrigin.indexedDB.map(x => x.name);
      result.push(record);

      try {
        record.frame = this.page.frames.find(x => x.securityOrigin === origin && x.isAttached);

        if (record.frame && !record.databaseNames.length) {
          const { databaseNames } = await this.devtoolsSession.send(
            'IndexedDB.requestDatabaseNames',
            {
              securityOrigin: origin,
            },
          );
          record.databaseNames = databaseNames;
        }
      } catch {
        // can throw if document not found in page
        record.frame = undefined;
      }
    }
    return result;
  }

  private storageForOrigin(securityOrigin: string): IDomStorageForOrigin {
    this.storageByOrigin[securityOrigin] ??= {
      indexedDB: [],
      localStorage: [],
      sessionStorage: [],
    };
    return this.storageByOrigin[securityOrigin];
  }

  private onDomStorageAdded(event: DomStorageItemAddedEvent): void {
    const timestamp = Date.now();
    const { isLocalStorage, securityOrigin } = event.storageId;
    // Chrome sends the origin with every DOMStorage event; a storage key alone isn't tracked
    if (!securityOrigin) return;

    const originStorage = this.storageForOrigin(securityOrigin);

    if (isLocalStorage) {
      originStorage.localStorage.push([event.key, event.newValue]);
    } else {
      originStorage.sessionStorage.push([event.key, event.newValue]);
    }
    this.emit('dom-storage-updated', {
      action: 'add',
      type: isLocalStorage ? 'localStorage' : 'sessionStorage',
      securityOrigin,
      key: event.key,
      value: event.newValue,
      timestamp,
    });
  }

  private onDomStorageRemoved(event: DomStorageItemRemovedEvent): void {
    const timestamp = Date.now();
    const { isLocalStorage, securityOrigin } = event.storageId;
    // Chrome sends the origin with every DOMStorage event; a storage key alone isn't tracked
    if (!securityOrigin) return;

    const originStorage = this.storageForOrigin(securityOrigin);

    const list = isLocalStorage ? originStorage.localStorage : originStorage.sessionStorage;
    const index = list.findIndex(x => x[0] === event.key);
    if (index >= 0) list.splice(index, 1);

    this.emit('dom-storage-updated', {
      action: 'remove',
      type: isLocalStorage ? 'localStorage' : 'sessionStorage',
      securityOrigin,
      key: event.key,
      timestamp,
    });
  }

  private onDomStorageUpdated(event: DomStorageItemUpdatedEvent): void {
    const timestamp = Date.now();
    const { isLocalStorage, securityOrigin } = event.storageId;
    // Chrome sends the origin with every DOMStorage event; a storage key alone isn't tracked
    if (!securityOrigin) return;

    const originStorage = this.storageForOrigin(securityOrigin);

    const list = isLocalStorage ? originStorage.localStorage : originStorage.sessionStorage;
    const index = list.findIndex(x => x[0] === event.key);
    if (index >= 0) list[index][1] = event.newValue;

    this.emit('dom-storage-updated', {
      action: 'update',
      type: isLocalStorage ? 'localStorage' : 'sessionStorage',
      securityOrigin,
      key: event.key,
      value: event.newValue,
      timestamp,
    });
  }

  private onDomStorageCleared(event: DomStorageItemsClearedEvent): void {
    const timestamp = Date.now();
    const { isLocalStorage, securityOrigin } = event.storageId;
    // Chrome sends the origin with every DOMStorage event; a storage key alone isn't tracked
    if (!securityOrigin) return;

    const originStorage = this.storageForOrigin(securityOrigin);

    const list = isLocalStorage ? originStorage.localStorage : originStorage.sessionStorage;
    if (!list?.length) return;

    for (const [key] of list.splice(0)) {
      this.emit('dom-storage-updated', {
        action: 'remove',
        type: isLocalStorage ? 'localStorage' : 'sessionStorage',
        securityOrigin,
        key,
        timestamp,
      });
    }
  }

  // Coalesce queued work, but queue another read if the earlier read is already in flight.
  private enqueueRefresh(key: string, read: () => Promise<void>): Promise<void> {
    const queued = this.queuedUpdates;
    if (!queued.has(key)) {
      queued.add(key);
      this.processingPromise = this.processingPromise.then(async () => {
        if (queued !== this.queuedUpdates) return;
        queued.delete(key);
        await read();
      });
    }
    return this.processingPromise;
  }

  private onIndexedDBListUpdated(event: IndexedDBListUpdatedEvent): Promise<void> {
    return this.enqueueRefresh(JSON.stringify([event.origin]), () => this.refreshList(event));
  }

  private async refreshList(event: IndexedDBListUpdatedEvent): Promise<void> {
    const timestamp = Date.now();
    const securityOrigin = event.origin;
    try {
      const dbs = await this.devtoolsSession.send('IndexedDB.requestDatabaseNames', {
        securityOrigin,
      });
      const originStorage = this.storageForOrigin(event.origin);
      const startNames = new Set(originStorage.indexedDB.map(x => x.name));
      const live = new Set(dbs.databaseNames);
      for (const name of startNames) {
        if (live.has(name)) continue;
        originStorage.indexedDB = originStorage.indexedDB.filter(x => x.name !== name);
        this.emit('dom-storage-updated', {
          action: 'remove',
          type: 'indexedDB',
          key: name,
          value: null,
          securityOrigin,
          timestamp,
        });
      }
      for (const name of dbs.databaseNames) {
        const existing = startNames.has(name);
        if (existing) continue;

        const db = await this.getLatestIndexedDB(securityOrigin, name);
        if (!originStorage.indexedDB.some(x => x.name === name)) originStorage.indexedDB.push(db);

        this.emit('dom-storage-updated', {
          action: 'add',
          type: 'indexedDB',
          key: name,
          value: null,
          meta: db,
          securityOrigin,
          timestamp,
        });
      }
    } catch (error) {
      if (error instanceof CanceledPromiseError) return;
      if ((error as { code?: number }).code === -32000) return;
      this.logger.info('DomStorageTracker.onIndexedDBListUpdated:ERROR', {
        error,
        event,
      });
    }
  }

  private onIndexedDBContentUpdated(event: IndexedDBContentUpdatedEvent): Promise<void> {
    const key = JSON.stringify([event.origin, event.databaseName, event.objectStoreName]);
    return this.enqueueRefresh(key, () => this.refreshContent(event));
  }

  private async refreshContent(event: IndexedDBContentUpdatedEvent): Promise<void> {
    const { origin: securityOrigin, databaseName, objectStoreName } = event;
    const timestamp = Date.now();
    try {
      const db = await this.getLatestIndexedDB(securityOrigin, databaseName);
      const objectStore = db.objectStores.find(x => x.name === objectStoreName);

      const metadata = await this.devtoolsSession.send('IndexedDB.getMetadata', {
        securityOrigin,
        databaseName,
        objectStoreName,
      });

      const originStorage = this.storageForOrigin(securityOrigin);
      const dbIndex = originStorage.indexedDB.findIndex(x => x.name === databaseName);
      if (dbIndex === -1) {
        originStorage.indexedDB.push(db);
      } else {
        originStorage.indexedDB[dbIndex].objectStores = db.objectStores;
      }

      this.emit('dom-storage-updated', {
        action: 'update',
        type: 'indexedDB',
        value: null,
        meta: { metadata, objectStore },
        key: `${databaseName}.${objectStoreName}`,
        securityOrigin,
        timestamp,
      });
    } catch (error) {
      if (error instanceof CanceledPromiseError) return;
      if ((error as { code?: number }).code === -32000) return;
      this.logger.info('DomStorageTracker.onIndexedDBContentUpdated', {
        error,
        event,
      });
    }
  }

  private async getLatestIndexedDB(
    securityOrigin: string,
    databaseName: string,
  ): Promise<IIndexedDB> {
    const { databaseWithObjectStores } = await this.devtoolsSession.send(
      'IndexedDB.requestDatabase',
      {
        databaseName,
        securityOrigin,
      },
    );
    return {
      ...databaseWithObjectStores,
      objectStores: databaseWithObjectStores.objectStores?.map(x => ({
        ...x,
        keyPath: flatKeypath(x.keyPath),
        indexes: x.indexes.map(y => ({
          ...y,
          keyPath: flatKeypath(y.keyPath),
        })),
      })),
      data: null,
    };
  }
}

function flatKeypath(keypath: KeyPath): string | string[] | null {
  if (keypath.type === 'null') return null;
  if (keypath.type === 'string') return keypath.string ?? null;
  return keypath.array ?? null;
}
