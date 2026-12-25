import { spawnSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';

// the scripts live in double-agent/ of the source tree (tests run from build/)
function script(name: string): string {
  for (const dir of [
    Path.resolve(__dirname, '../..'),
    Path.resolve(__dirname, '../../../../double-agent'),
  ]) {
    const path = Path.join(dir, name);
    if (Fs.existsSync(path)) return path;
  }
  throw new Error(`${name} not found`);
}

// runs a script with rsync and ssh replaced by stubs that log their arguments and input
function runWithStubs(name: string, failing: string[] = []): { status: number; calls: string } {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-scripts-'));
  const log = Path.join(dir, 'calls.log');
  for (const tool of ['rsync', 'ssh']) {
    Fs.writeFileSync(
      Path.join(dir, tool),
      `#!/usr/bin/env bash\n{ echo "${tool} $*"; [ -t 0 ] || cat; } >> "${log}"\nexit ${failing.includes(tool) ? 1 : 0}\n`,
      { mode: 0o755 },
    );
  }
  const result = spawnSync('bash', [script(name)], {
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      REMOTE: '192.0.2.1',
      DA_SSH_KEY: '/dev/null',
    },
    input: '',
    encoding: 'utf8',
  });
  const calls = Fs.existsSync(log) ? Fs.readFileSync(log, 'utf8') : '';
  Fs.rmSync(dir, { recursive: true, force: true });
  return { status: result.status, calls };
}

const describeWithBash = process.platform === 'win32' ? describe.skip : describe;

describeWithBash('DoubleAgent server scripts (#231)', () => {
  test('deploy.sh stops when the copy fails', () => {
    const { status, calls } = runWithStubs('deploy.sh', ['rsync']);
    expect(status).not.toBe(0);
    expect(calls).toContain('rsync ');
    // the remote build and restart never ran
    expect(calls).not.toMatch(/^ssh /m);
  });

  test('deploy.sh stops the remote steps at the first failure', () => {
    const { calls } = runWithStubs('deploy.sh');
    expect(calls).toMatch(/set -e\n/);
  });

  test('run.sh stops only the DoubleAgent it started', () => {
    const { calls } = runWithStubs('run.sh');
    expect(calls).not.toContain('killall');
    expect(calls).toContain('kill -- -');
  });
});

test('a compiled file whose source is gone is removed from build/ (#232)', () => {
  // eslint-disable-next-line global-require,import/no-dynamic-require
  const removeStaleBuild = require(script('removeStaleBuild.js'));
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-build-'));
  try {
    const write = (path: string): void => {
      Fs.mkdirSync(Path.dirname(Path.join(dir, path)), { recursive: true });
      Fs.writeFileSync(Path.join(dir, path), '');
    };
    write('analyze/lib/Kept.ts');
    write('collect/public/page.js');
    for (const file of [
      'Kept.js',
      'Kept.d.ts',
      'Kept.js.map',
      'Gone.js',
      'Gone.d.ts',
      'Gone.js.map',
    ]) {
      write(`build/analyze/lib/${file}`);
    }
    write('build/collect/public/page.js');
    write('build/node_modules/x/index.js');

    expect(removeStaleBuild(dir).sort()).toEqual(
      ['analyze/lib/Gone.d.ts', 'analyze/lib/Gone.js', 'analyze/lib/Gone.js.map'].map(x =>
        Path.normalize(x),
      ),
    );
    expect(Fs.existsSync(Path.join(dir, 'build/analyze/lib/Kept.js'))).toBe(true);
    expect(Fs.existsSync(Path.join(dir, 'build/collect/public/page.js'))).toBe(true);
    expect(Fs.existsSync(Path.join(dir, 'build/node_modules/x/index.js'))).toBe(true);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
