import * as Fs from 'fs';
import * as Path from 'path';
import * as Os from 'os';
import replaceDirWhenValid, { assertJsonFilesParse } from '../lib/replaceDirWhenValid';
test('reject concurrent writers and leave old results in place on failure', async () => {
  const root = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'publish-'));
  const dest = Path.join(root, 'data');
  Fs.mkdirSync(dest);
  Fs.writeFileSync(Path.join(dest, 'result.json'), '{}');
  try {
    await expect(
      replaceDirWhenValid(
        dest,
        async stage => {
          await expect(
            replaceDirWhenValid(dest, () => {}, assertJsonFilesParse),
          ).rejects.toMatchObject({ code: 'EEXIST' });
          Fs.writeFileSync(Path.join(stage, 'result.json'), 'bad');
        },
        assertJsonFilesParse,
      ),
    ).rejects.toThrow('not valid JSON');
    expect(Fs.readFileSync(Path.join(dest, 'result.json'), 'utf8')).toBe('{}');
  } finally {
    Fs.rmSync(root, { recursive: true, force: true });
  }
});
