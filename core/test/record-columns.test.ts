import Database from 'better-sqlite3';
import DetachedElementsTable from '../models/DetachedElementsTable';
import ScreenshotsTable from '../models/ScreenshotsTable';
import FocusEventsTable from '../models/FocusEventsTable';

let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
});
afterEach(() => {
  db.close();
});
test('reloading screenshots preserves numeric order and fractional timestamps', () => {
  const writer = new ScreenshotsTable(db);
  for (const timestamp of [9, 10, 1000.25])
    writer.insert({ tabId: 1, timestamp, image: Buffer.from(String(timestamp)) });
  writer.runPendingInserts();
  const reader = new ScreenshotsTable(db);
  expect(reader.getScreenshotTimesByTabId().get(1)).toEqual([9, 10, 1000.25]);
  expect(reader.getImage(1, 1000.25).toString()).toBe('1000.25');
});
test('a mirror update before flush preserves the original node path', () => {
  const table = new DetachedElementsTable(db);
  const item: any = { name: 'item', nodePath: ['document', 'body'], documentUrl: 'before' };
  table.insert(item);
  item.documentUrl = 'after';
  item.outerHTML = '<body>ok</body>';
  table.updateHtml(item);
  table.runPendingInserts();
  expect(table.getByName('item')[0]).toMatchObject({
    nodePath: 'document.body',
    documentUrl: 'after',
    outerHTML: item.outerHTML,
  });
});
for (const legacy of [false, true]) {
  test(`focus events retain their command with legacy schema = ${legacy}`, () => {
    if (legacy) {
      db.exec(
        'CREATE TABLE FocusEvents(tabId INTEGER,frameId INTEGER,event INTEGER,targetNodeId INTEGER,relatedTargetNodeId INTEGER,timestamp DATETIME)',
      );
      db.exec('INSERT INTO FocusEvents VALUES (1,2,0,4,5,9)');
    }
    const table = new FocusEventsTable(db);
    const event = table.insert(1, 2, 77, [0, 4, 5, 10] as any);
    table.runPendingInserts();
    expect(table.all().at(-1)).toMatchObject({ commandId: 77, timestamp: 10 });
    expect(event).toMatchObject({ commandId: 77 });
    if (legacy) {
      expect(
        db.prepare('SELECT commandId FROM FocusEvents WHERE timestamp=9').pluck().get(),
      ).toBeNull();
      expect(table.all()[0].timestamp).toBe(9);
      expect(table.all()[0].commandId).toBeUndefined();
    }
  });
}
