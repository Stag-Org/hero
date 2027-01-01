import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';

test('a configured directory stays outside per-run cleanup', () => {
  const root = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'report-root-'));
  try {
    Fs.writeFileSync(Path.join(root, 'keep'), 'sample');
    const script =
      'process.stdout.write(require(' +
      JSON.stringify(require.resolve('../lib/doubleAgentEnv')) +
      ').probesDataDir)';
    const run = () =>
      execFileSync(process.execPath, ['-e', script], {
        encoding: 'utf8',
        env: { ...process.env, DA_PROBES_DATA_DIR: root },
      });
    const one = run();
    const two = run();
    expect(Path.dirname(one)).toEqual(root);
    expect(Path.dirname(two)).toEqual(root);
    expect(one).not.toEqual(two);
    expect(Fs.readFileSync(Path.join(root, 'keep'), 'utf8')).toBe('sample');
  } finally {
    Fs.rmSync(root, { recursive: true, force: true });
  }
});
