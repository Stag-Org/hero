import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
test('current format readings survive a round trip alongside a hash', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'reading-'));
  try {
    const webGl = { parameters: { 1: 2 }, extensions: [] };
    const data = [{ components: { webgl: 'hash' }, webGl }];
    Fs.writeFileSync(Path.join(dir, 'browser-fingerprints.json'), JSON.stringify({ data }));
    const tool = Path.resolve(__dirname, '../../../../plugins/default-browser-emulator/devices/importProfileCapture.cjs');
    const result = execFileSync(process.execPath, [tool, dir], { encoding: 'utf8' });
    expect(JSON.parse(result).webGl).toMatchObject(webGl);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
