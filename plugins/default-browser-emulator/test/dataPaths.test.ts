import * as Fs from 'node:fs';
import * as Os from 'node:os';
import * as Path from 'node:path';
import { readDataPath } from '../paths';
import * as Paths from '../paths.json';

test('only a missing override falls back silently', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'data-paths-'));
  const file = Path.join(dir, 'paths.local.json');
  try {
    expect(readDataPath(dir)).toBe(Path.resolve(dir, Paths['emulator-data']));
    for (const invalid of ['{"emulator-data":"test",}', 'null', '[]', '{"emulator-data":""}']) {
      Fs.writeFileSync(file, invalid);
      expect(() => readDataPath(dir)).toThrow(file);
    }
    Fs.writeFileSync(file, '{"emulator-data":"test"}');
    expect(readDataPath(dir)).toBe(Path.resolve(dir, 'test'));
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
