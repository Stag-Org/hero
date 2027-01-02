import { existsAsync } from '@stag-org/commons/lib/fileUtils';
import { bindFunctions } from '@stag-org/commons/lib/utils';
import * as Fs from 'fs';
import * as Path from 'path';
import ISessionRegistry from '../interfaces/ISessionRegistry';
import SessionDb from './SessionDb';
import { assertValidSessionId } from '../lib/SessionIds';

export default class DefaultSessionRegistry implements ISessionRegistry {
  // keyed by the resolved path of each database: one session id can have a database in more than one directory
  private byPath: {
    [dbPath: string]: { db: SessionDb; deleteRequested?: boolean; connections: number };
  } = {};

  constructor(public defaultDir: string) {
    if (!Fs.existsSync(this.defaultDir)) Fs.mkdirSync(this.defaultDir, { recursive: true });
    bindFunctions(this);
  }

  public create(sessionId: string, customPath?: string): SessionDb {
    const dbPath = this.resolvePath(sessionId, customPath);
    const previous = this.byPath[dbPath];
    if (previous) {
      if (!previous.db.readonly || previous.connections > 1)
        throw new Error('Recording is still in use');
      previous.db.close();
      delete this.byPath[dbPath];
    }
    const db = new SessionDb(sessionId, dbPath);
    // An authorized caller can reopen a recording to read its collected assets.
    if (db.session.get()) db.commands.loadHistory();
    this.byPath[dbPath] = { db, connections: 1 };
    return db;
  }

  public async ids(): Promise<string[]> {
    if (!(await existsAsync(this.defaultDir))) return [];

    const sessionIds: string[] = [];
    for (const dbName of await Fs.promises.readdir(this.defaultDir)) {
      if (!dbName.endsWith('.db')) continue;
      const sessionId = dbName.slice(0, -3);
      sessionIds.push(sessionId);
    }
    return sessionIds;
  }

  public async get(sessionId: string, customPath?: string): Promise<SessionDb> {
    if (sessionId.endsWith('.db')) sessionId = sessionId.slice(0, -3);
    const dbPath = this.resolvePath(sessionId, customPath);
    const entry = this.byPath[dbPath];
    if (!entry?.db?.isOpen || entry?.connections === 0) {
      this.byPath[dbPath] = {
        db: new SessionDb(sessionId, dbPath, {
          readonly: true,
          fileMustExist: true,
        }),
        connections: 1,
      };
    }
    return this.byPath[dbPath]?.db;
  }

  public async retain(sessionId: string, customPath?: string): Promise<SessionDb> {
    if (sessionId.endsWith('.db')) sessionId = sessionId.slice(0, -3);
    const entry = this.byPath[this.resolvePath(sessionId, customPath)];
    if (!entry?.db?.isOpen) {
      return this.get(sessionId, customPath);
    }

    entry.connections += 1;
    return entry.db;
  }

  public async release(db: SessionDb): Promise<void> {
    const entry = this.byPath[this.resolvePath(db.sessionId, db.path)];
    if (!entry || entry.db !== db) return;
    if (!db.readonly) {
      if (entry.connections > 1) entry.connections -= 1;
      return;
    }
    await this.close(db.sessionId, false, db.path);
  }

  public async close(
    sessionId: string,
    isDeleteRequested: boolean,
    customPath?: string,
  ): Promise<void> {
    if (sessionId.endsWith('.db')) sessionId = sessionId.slice(0, -3);
    const dbPath = this.resolvePath(sessionId, customPath);
    const entry = this.byPath[dbPath];
    if (!entry) return;
    entry.connections -= 1;
    entry.deleteRequested ||= isDeleteRequested;

    if (entry.connections < 1) {
      delete this.byPath[dbPath];
      entry.db.close();
      if (entry.deleteRequested) {
        try {
          Fs.rmSync(entry.db.path);
        } catch {}
      }
    } else if (!entry.db?.readonly) {
      entry.db.recycle();
    }
  }

  public async shutdown(): Promise<void> {
    for (const [key, value] of Object.entries(this.byPath)) {
      value.db.close();
      if (value.deleteRequested) {
        try {
          await Fs.promises.rm(value.db.path);
        } catch {}
      }
      delete this.byPath[key];
    }
    return Promise.resolve();
  }

  public async store(sessionId: string, db: Buffer): Promise<SessionDb> {
    await Fs.promises.writeFile(this.resolvePath(sessionId), db);
    return this.get(sessionId);
  }

  private resolvePath(sessionId: string, customPath?: string): string {
    assertValidSessionId(sessionId);
    return Path.resolve(customPath ?? Path.join(this.defaultDir, `${sessionId}.db`));
  }
}
