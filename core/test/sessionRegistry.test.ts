import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import Commands from '../lib/Commands';
import DefaultSessionRegistry from '../dbs/DefaultSessionRegistry';

let dir: string;
beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-session-registry-'));
});
afterEach(() => Fs.rmSync(dir, { recursive: true, force: true }));

describe('DefaultSessionRegistry', () => {
  it('closes a session database that a reader still held when its session closed (#201)', async () => {
    const registry = new DefaultSessionRegistry(dir);
    const writer = registry.create('recycled-session');
    // a reader (Time Travel's DomStateGenerator) holds the live session's database
    const reader = await registry.retain('recycled-session');
    expect(reader).toBe(writer);

    // the session closes: the database is reopened read-only for the reader
    await registry.close('recycled-session', false);
    expect(reader.isOpen).toBe(true);
    expect(reader.readonly).toBe(true);
    expect(reader.frames.mainFrameIds()).toEqual(new Set());

    // then the reader lets go: this used to flush through the closed writer and throw
    await expect(registry.close('recycled-session', false)).resolves.toBeUndefined();
    expect(reader.isOpen).toBe(false);
  });

  it('shuts down while a reader holds a closed session database (#201)', async () => {
    const registry = new DefaultSessionRegistry(dir);
    registry.create('recycled-session');
    await registry.retain('recycled-session');
    await registry.close('recycled-session', false);

    await expect(registry.shutdown()).resolves.toBeUndefined();
  });
});

test('a new run cannot append to a prior recording', async () => {
  const registry = new DefaultSessionRegistry(dir);
  const db = registry.create('previous');
  db.snippets.insert('original', 1, 0, 1);
  await registry.close('previous', false);
  expect(() => registry.create('previous')).toThrow('already exists');
  const old = await registry.get('previous');
  expect(old.snippets.getByName('original')).toHaveLength(1);
  await registry.shutdown();
});

test('two tabs may record their own first flow and handler', async () => {
  const registry = new DefaultSessionRegistry(dir);
  const db = registry.create('flows-test');
  for (const tabId of [1, 2]) {
    db.flowHandlers.insert({ tabId, id: 1, callsite: '[]' });
    db.flowCommands.insert({ tabId, id: 1, parentId: 0, callsite: '[]' });
  }
  db.flush();
  expect(
    db.flowCommands
      .all()
      .map(r => r.tabId)
      .sort(),
  ).toEqual([1, 2]);
  expect(
    db.flowHandlers
      .all()
      .map(r => r.tabId)
      .sort(),
  ).toEqual([1, 2]);
  await registry.shutdown();
});

test('a resumed client cannot replace a recorded command with the same id and retry', async () => {
  const registry = new DefaultSessionRegistry(dir);
  const db = registry.create('resume-test');
  const commands = new Commands(db);
  for (const retryNumber of [0, 1, 0]) {
    const meta = commands.create(1, 1, 1, 'example', [], {
      commandId: 8,
      retryNumber,
      startTime: 1,
      sendTime: 2,
    });
    commands.onStart(meta, 3);
  }
  db.flush();
  expect(commands.history.map(m => [m.id, m.retryNumber])).toEqual([
    [8, 0],
    [8, 1],
    [9, 0],
  ]);
  expect(db.commands.all()).toHaveLength(3);
  await registry.shutdown();
});
