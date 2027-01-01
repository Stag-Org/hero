import Tab from '../lib/Tab';
import StorageChangesTable from '../models/StorageChangesTable';
import Database from 'better-sqlite3';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
});
afterEach(() => {
  db.close();
});

for (const flush of [false, true]) {
  test(`latest matching update wins with flush = ${flush}`, () => {
    const table = new StorageChangesTable(db);
    const filter = {
      securityOrigin: 'https://example.test',
      type: 'localStorage',
      action: 'update',
      key: 'phase',
    } as const;
    for (const value of ['loading', 'ready'])
      table.insert(1, 2, { ...filter, value, timestamp: 10 } as any);
    table.insert(2, 2, { ...filter, value: 'other', timestamp: 11 } as any);
    if (flush) table.runPendingInserts();
    const tab = { id: 1, session: { db: { storageChanges: table } } };
    expect(Tab.prototype.findStorageChange.call(tab, filter as any)?.value).toBe('ready');
    expect(table.findChange(1, filter as any)?.value).toBe('loading');
    table.runPendingInserts();
    table.insert(1, 2, { ...filter, value: 'later', timestamp: 12 } as any);
    expect(table.findChange(1, filter as any)?.value).toBe('loading');
    expect(Tab.prototype.findStorageChange.call(tab, filter as any)?.value).toBe('later');
  });
  test(`a keyless removal matches null without matching the empty key, flush = ${flush}`, () => {
    const table = new StorageChangesTable(db);
    const filter = {
      securityOrigin: 'https://example.test',
      type: 'cookie',
      action: 'remove',
      key: null,
    };
    table.insert(1, 2, { ...filter, key: undefined, timestamp: 10 } as any);
    table.insert(1, 2, { ...filter, key: '', timestamp: 11 } as any);
    if (flush) table.runPendingInserts();
    expect(table.findChange(1, filter as any)?.timestamp).toBe(10);
  });
}
