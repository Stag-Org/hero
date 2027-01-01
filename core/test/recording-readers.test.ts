import * as Fs from 'node:fs';
import * as Os from 'node:os';
import * as Path from 'node:path';
import DefaultSessionRegistry from '../dbs/DefaultSessionRegistry';
import DetachedAssets from '../lib/DetachedAssets';
import Session from '../lib/Session';

let dir: string;
let registry: DefaultSessionRegistry;
beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-read-'));
  registry = new DefaultSessionRegistry(dir);
});
afterEach(async () => {
  await registry.shutdown();
  Fs.rmSync(dir, { recursive: true, force: true });
});
test('unflushed snippet values and names are visible without closing the writer', async () => {
  const db = registry.create('local-recording');
  db.snippets.insert('phase', 'ready', 1, 2);
  expect(DetachedAssets.getSnippets(db, 'phase').map(x => x.value)).toEqual(['ready']);
  db.snippets.insert('next', 'new', 3, 4);
  expect((await DetachedAssets.getNames(db)).snippets).toEqual(['phase', 'next']);
  expect(db.isOpen).toBe(true);
});
test('temporary readers close after an asset read without closing retained readers', async () => {
  const writer = registry.create('local-recording');
  writer.snippets.insert('phase', 'ready', 1, 2);
  await registry.close('local-recording', false);
  const owner = Object.assign(Object.create(Session.prototype), {
    id: 'reader-local',
    options: {},
    core: { sessionRegistry: registry },
  });
  const reader = await registry.retain('local-recording');
  await owner.getSnippets('local-recording', 'phase');
  expect(reader.isOpen).toBe(true);
  await registry.release(reader);
  expect(reader.isOpen).toBe(false);
  const spy = vi.spyOn(registry, 'get');
  expect((await owner.getCollectedAssetNames('local-recording')).snippets).toEqual(['phase']);
  const latest = await spy.mock.results.at(-1)!.value;
  expect(latest.isOpen).toBe(false);
});
test('missing metadata releases the temporary reader on an error', async () => {
  registry.create('empty-recording');
  await registry.close('empty-recording', false);
  const spy = vi.spyOn(registry, 'get');
  await expect(
    Session.restoreOptionsFromSessionRecord({}, 'empty-recording', {
      sessionRegistry: registry,
    } as any),
  ).rejects.toThrow(/no session record/);
  const reader = await spy.mock.results.at(-1)!.value;
  expect(reader.isOpen).toBe(false);
});
