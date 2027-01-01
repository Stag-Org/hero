import { DomActionType } from '@stag-org/hero-interfaces/IDomChangeEvent';
import DomChangesTable from '../models/DomChangesTable';
import Database from 'better-sqlite3';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
});
afterEach(() => {
  db.close();
});

test('the next same-frame navigation bounds doctype lookup', () => {
  const rows = [
    { action: DomActionType.newDocument, frameId: 1, timestamp: 100, textContent: 'one' },
    { action: DomActionType.newDocument, frameId: 1, timestamp: 200, textContent: 'two' },
    { action: DomActionType.added, frameId: 1, timestamp: 200, nodeType: 10, textContent: 'html' },
  ];
  const data = DomChangesTable.toDomRecording(rows as any, new Set([1]));
  expect(data.documents.map(x => x.doctype)).toEqual([null, 'html']);
});
test('late iframe changes do not displace a document paint index', () => {
  const data = DomChangesTable.toDomRecording(
    [
      { action: DomActionType.newDocument, frameId: 1, timestamp: 200, textContent: 'one' },
      { action: DomActionType.added, frameId: 2, timestamp: 150 },
    ] as any,
    new Set([1]),
  );
  const [doc] = data.documents;
  expect(data.paintEvents[doc.paintEventIndex].timestamp).toBe(200);
});
test('the initial subscription includes each inflated pending change exactly once', async () => {
  const table = new DomChangesTable(db);
  table.insert(1, 2, 3, 4, [
    DomActionType.added,
    { id: 1, attributes: { lang: 'en' } },
    100,
    1,
  ] as any);
  const initial = await new Promise<any[]>(resolve => table.subscribe(resolve));
  expect(initial).toHaveLength(1);
  expect(initial[0].attributes).toEqual({ lang: 'en' });
  expect(table.all()).toHaveLength(1);
  table.unsubscribe();
});
