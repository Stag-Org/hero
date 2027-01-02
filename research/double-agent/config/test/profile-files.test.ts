import * as Fs from 'node:fs';
import * as Os from 'node:os';
import * as Path from 'node:path';
import { gzipSync } from 'node:zlib';
import { extractProfilePathsMap, importProfile } from '../lib/ProfileUtils';

test('both encoding transitions use the latest file and a broken archive never writes a plain copy', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-inputs-'));
  try {
    const file = Path.join(dir, 'fixture.json');
    const gz = file + '.gz';
    const load = () => importProfile(extractProfilePathsMap(dir, 'a').fixture.a, 'a');
    Fs.writeFileSync(file, JSON.stringify({ userAgentId: 'a', data: 1 }));
    Fs.writeFileSync(gz, gzipSync(JSON.stringify({ userAgentId: 'a', data: 2 })));
    Fs.utimesSync(file, 1, 1);
    expect(load()).toMatchObject({ data: 2 });
    Fs.utimesSync(gz, 0, 0);
    expect(load()).toMatchObject({ data: 1 });
    Fs.unlinkSync(file);
    Fs.writeFileSync(gz, gzipSync('incomplete').subarray(0, 10));
    expect(load).toThrow();
    expect(Fs.existsSync(file)).toBe(false);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('mismatched assignments and mixed components fail at import', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-parts-'));
  try {
    const write = (userAgentId: string) => {
      const filename = Path.join(dir, userAgentId + '.json');
      Fs.writeFileSync(filename, JSON.stringify({ userAgentId, data: 1 }));
      return filename;
    };
    const http = write('a');
    const https = write('b');
    expect(() => importProfile(https, 'a')).toThrow(/identity mismatch/);
    expect(() => importProfile({ http, https })).toThrow(/identity mismatch/);
    expect(importProfile({ http, https: http }, 'a')).toMatchObject({
      data: { http: 1, https: 1 },
    });
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
