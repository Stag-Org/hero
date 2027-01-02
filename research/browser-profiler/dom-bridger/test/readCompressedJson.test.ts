import * as Fs from 'node:fs';
import * as Path from 'node:path';
import * as Os from 'node:os';
import { gzipSync } from 'node:zlib';
import readCompressedJson from '../lib/readCompressedJson';
test('invalid gzip rejects with its path and decompression cause', async () => {
  const root = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'compressed-'));
  try {
    const file = Path.join(root, 'fixture.json.gz');
    Fs.writeFileSync(file, gzipSync('{}').subarray(0, 9));
    await expect(readCompressedJson(file)).rejects.toMatchObject({
      message: expect.stringContaining(file),
      cause: { code: 'Z_BUF_ERROR' },
    });
  } finally {
    Fs.rmSync(root, { recursive: true, force: true });
  }
});
