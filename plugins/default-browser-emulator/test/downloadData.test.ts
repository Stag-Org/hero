import * as Fs from 'fs/promises';
import { createReadStream } from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import * as Tar from 'tar';
import { installArchive } from '../bin/downloadData';

test('unpacks the catalog and data at the same level and rejects broken downloads', async () => {
  const root = await Fs.mkdtemp(Path.join(Os.tmpdir(), 'catalog-'));
  const destination = Path.join(root, 'data');
  const file = Path.join(root, 'test.tgz');
  try {
    await Fs.mkdir(Path.join(root, 'wrap/as-chrome-1'), { recursive: true });
    await Fs.writeFile(Path.join(root, 'wrap/as-chrome-1/value'), 'ok');
    await Fs.writeFile(Path.join(root, 'wrap/browserEngineOptions.json'), '[{"id":"chrome-1"}]');
    await Tar.create({ file, cwd: root, gzip: true }, ['wrap']);
    await installArchive(createReadStream(file), destination);
    expect(await Fs.readFile(Path.join(destination, 'as-chrome-1/value'), 'utf8')).toBe('ok');
    await Fs.writeFile(file, 'invalid');
    await expect(installArchive(createReadStream(file), destination)).rejects.toThrow();
    expect(
      await Fs.readFile(Path.join(destination, 'browserEngineOptions.json'), 'utf8'),
    ).toContain('chrome-1');
  } finally {
    await Fs.rm(root, { recursive: true, force: true });
  }
});
