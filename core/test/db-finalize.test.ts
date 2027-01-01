import SessionDb from '../dbs/SessionDb';
import env from '../env';

afterEach(() => vi.restoreAllMocks());
for (const stage of ['flush', 'journal']) {
  test(`close releases the sqlite handle after a failed ${stage}`, () => {
    const db = new SessionDb('test-session', ':memory:');
    const sqlite = (db as any).db;
    const wal = env.enableSqliteWal;
    const error = new Error(
      stage === 'flush' ? 'attempt to write a readonly database' : 'database is locked',
    );
    try {
      (env as any).enableSqliteWal = true;
      if (stage === 'flush')
        vi.spyOn(db, 'flush').mockImplementationOnce(() => {
          throw error;
        });
      else
        vi.spyOn(sqlite, 'pragma').mockImplementationOnce(() => {
          throw error;
        });
      expect(() => db.close()).toThrow(error);
      expect(sqlite.open).toBe(false);
      expect(db.isOpen).toBe(false);
      expect(() => db.close()).not.toThrow();
    } finally {
      (env as any).enableSqliteWal = wal;
      if (sqlite.open) sqlite.close();
    }
  });
}
test('a direct flush error keeps the writer available for retry', () => {
  const db = new SessionDb('test-session', ':memory:');
  try {
    const write = (db as any).batchInsert;
    (db as any).batchInsert = () => {
      throw new Error('busy');
    };
    expect(() => db.flush()).toThrow('busy');
    expect(db.isOpen).toBe(true);
    (db as any).batchInsert = write;
    db.flush();
  } finally {
    db.close();
  }
});
