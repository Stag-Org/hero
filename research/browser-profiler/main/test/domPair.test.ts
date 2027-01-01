import { promises as Fs } from 'fs';
import * as Path from 'path';
import * as Os from 'os';
import { gzipSync, gunzipSync } from 'zlib';
import { publishPair } from '../lib/domPair';
test.each([
  [true, true],
  [false, false],
  [false, true],
  [true, false],
])('pairs captures %s %s', async (a, b) => {
  const root = await Fs.mkdtemp(Path.join(Os.tmpdir(), 'pair-'));
  try {
    for (const [i, gz] of [a, b].entries()) {
      await Fs.mkdir(Path.join(root, String(i)));
      await Fs.writeFile(
        Path.join(root, String(i), 'dom.json' + (gz ? '.gz' : '')),
        gz ? gzipSync(String(i)) : String(i),
      );
    }
    await publishPair(root + '/0', root + '/1', root + '/out', 'dom', 1);
    for (const i of [1, 2])
      expect(gunzipSync(await Fs.readFile(root + '/out/dom--' + i + '.json.gz')).toString()).toBe(
        String(i - 1),
      );
  } finally {
    await Fs.rm(root, { recursive: true, force: true });
  }
});
