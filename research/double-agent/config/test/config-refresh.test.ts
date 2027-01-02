import * as Fs from 'node:fs';
import * as Path from 'node:path';
import * as Os from 'node:os';
import Config from '../index';
import updatePathPatterns from '../scripts/updatePathPatterns';

test('a malformed input leaves both directories unchanged and valid updates reach the compiled copy', async () => {
  const root = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-config-'));
  const dirs = ['input', 'source', 'build'].map(x => Path.join(root, x));
  try {
    for (const dir of dirs) Fs.mkdirSync(dir);
    const filename = 'example.json';
    const content = JSON.stringify({
      added: [],
      removed: [],
      changed: ['value'],
      changedOrder: [],
      extraAdded: [],
      extraChanged: [],
    });
    Fs.writeFileSync(Path.join(dirs[0], filename), content);
    const broken = Path.join(dirs[0], 'other.json');
    for (const invalid of ['{', '{}']) {
      Fs.writeFileSync(broken, invalid);
      await expect(updatePathPatterns(dirs[0], dirs[1], dirs[2])).rejects.toThrow();
      for (const dir of dirs.slice(1)) expect(Fs.readdirSync(dir)).toEqual([]);
    }
    Fs.unlinkSync(broken);
    await updatePathPatterns(dirs[0], dirs[1], dirs[2]);
    for (const dir of dirs.slice(1))
      expect(Fs.readFileSync(Path.join(dir, filename), 'utf8')).toBe(content);
  } finally {
    Fs.rmSync(root, { recursive: true, force: true });
  }
});
test('a failed ID import does not cache a partial result', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-ids-'));
  const old = Config.probesDataDir;
  try {
    (Config as any).probesDataDir = dir;
    const ids = Path.join(dir, 'probe-ids');
    Fs.mkdirSync(ids);
    Fs.writeFileSync(Path.join(ids, 'a.json'), '{}');
    Fs.writeFileSync(Path.join(ids, 'b.json'), '{');
    expect(() => Config.probeIdsMap).toThrow();
    Fs.writeFileSync(Path.join(ids, 'b.json'), '{}');
    expect(Config.probeIdsMap).toEqual({ a: {}, b: {} });
  } finally {
    (Config as any).probesDataDir = old;
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
