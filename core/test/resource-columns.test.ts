import { gzipSync, deflateSync } from 'node:zlib';
import ResourcesTable from '../models/ResourcesTable';
import Database from 'better-sqlite3';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
});
afterEach(() => {
  db.close();
});

function record(
  table: ResourcesTable,
  headers: Record<string, string | string[]> = {},
  body?: Buffer,
) {
  const resource = {
    id: 1,
    request: { url: 'https://example.test', timestamp: 1, method: 'GET' },
    response: { timestamp: 10, headers },
  };
  table.insert(1, resource as any, undefined, body, {} as any);
  table.runPendingInserts();
  return resource;
}
for (const timestamp of [undefined, 10]) {
  test(`browser failures use completion time when header time is ${timestamp}`, () => {
    const table = new ResourcesTable(db);
    const resource = record(table);
    const response = { browserLoadedTime: 90, browserLoadFailure: 'failed', timestamp };
    table.mergeWithExisting(1, resource as any, { response } as any, {} as any);
    table.runPendingInserts();
    expect(table.all()[0].browserLoadedTimestamp).toBe(90);
    expect(table.withResponseTimeInRange(1, 80, 100)).toHaveLength(1);
    expect(resource.response).toMatchObject({ browserLoadedTime: 90 });
  });
}
test('header case cannot change how stored data is decompressed', async () => {
  const table = new ResourcesTable(db);
  record(table, { 'Content-encoding': 'GZip' }, gzipSync('payload'));
  expect((await table.getResourceBodyById(1))?.toString()).toBe('payload');
});
test('multiple codings persist as text and decode in reverse order', async () => {
  const table = new ResourcesTable(db);
  const bytes = deflateSync(gzipSync('payload'));
  record(table, { 'Content-Encoding': ['gzip', 'deflate'] }, bytes);
  expect(await table.getResourceBodyById(1, false)).toEqual(bytes);
  expect((await table.getResourceBodyById(1))?.toString()).toBe('payload');
});
