import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import SessionDb from '../dbs/SessionDb';
import NetworkDb from '../dbs/NetworkDb';

test.each(['insert', 'commit'])('queued records survive a failed %s and retry once', phase => {
  const session = new SessionDb('retry', ':memory:');
  const db = session.snippets.db;
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('CREATE TABLE parent (id INTEGER PRIMARY KEY)');
  db.exec('CREATE TABLE child (id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED)');
  const failure =
    phase === 'insert' ? "SELECT RAISE(ABORT, 'row failure')" : 'INSERT INTO child VALUES (123)';
  db.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON Snippets WHEN NEW.name = 'b' BEGIN " + failure + '; END',
  );
  for (const name of ['a', 'b', 'c']) session.snippets.insert(name, 1, 10, 1);
  try {
    expect(() => session.flush()).toThrow();
    expect(session.snippets.all()).toHaveLength(0);
    expect(session.snippets.findPendingInserts(() => true)).toHaveLength(3);
    db.exec('DROP TRIGGER fail');
    session.flush();
    session.flush();
    expect(session.snippets.all().map(r => r.name)).toEqual(['a', 'b', 'c']);
  } finally {
    db.exec('DROP TRIGGER IF EXISTS fail');
    session.close();
  }
});
test('session and network timers retry after contention while explicit flush still throws', () => {
  vi.useFakeTimers();
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-db-'));
  const session = new SessionDb('retry', ':memory:');
  const network = new NetworkDb(dir);
  try {
    const calls = [session, network].map(writer =>
      vi.spyOn(writer, 'flush').mockImplementationOnce(() => {
        throw new Error('database is locked');
      }),
    );
    vi.advanceTimersByTime(10000);
    for (const call of calls) expect(call).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    vi.restoreAllMocks();
    session.close();
    network.close();
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('storage lookups see pending rows and enumeration preserves insertion order', () => {
  const db = new SessionDb('pending-storage', ':memory:');
  try {
    const filter = {
      action: 'add',
      securityOrigin: 'https://example.org',
      type: 'localStorage',
      key: 'key',
    } as any;
    db.storageChanges.insert(1, 1, { ...filter, value: 'a', timestamp: 1 });
    expect(db.storageChanges.findChange(1, filter)?.value).toBe('a');
    expect(db.storageChanges.findChange(2, filter)).toBeFalsy();
    db.storageChanges.insert(1, 1, { ...filter, value: 'b', timestamp: 2 });
    db.flush();
    expect(db.storageChanges.all().map(x => x.value)).toEqual(['a', 'b']);
    expect(db.storageChanges.findChange(1, filter)?.value).toBe('a');
  } finally {
    db.close();
  }
});
