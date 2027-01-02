import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';

const researchDir = Path.resolve(__dirname, '../..');

// research's tracked shell scripts, PowerShell scripts and package.json scripts
function researchScripts(): { file: string; text: string }[] {
  // without git's own variables: a hook (pre-push) sets GIT_DIR, and git then lists from the repository's top, not cwd
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
  );
  let files: string[];
  try {
    files = execFileSync('git', ['ls-files', '-z', '--', '*.sh', '*.ps1', '*package.json'], {
      cwd: researchDir,
      encoding: 'utf8',
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
      .split('\0')
      .filter(Boolean);
  } catch (error) {
    // Source archives lack repository metadata. Walk sources without following dependency links.
    files = [];
    function visit(dir: string): void {
      for (const item of Fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.git', 'dist', 'build'].includes(item.name)) continue;
        const file = Path.join(dir, item.name);
        if (item.isDirectory()) visit(file);
        else if (item.isFile() && /(?:\.sh|\.ps1|package\.json)$/.test(item.name))
          files.push(Path.relative(researchDir, file).split(Path.sep).join('/'));
      }
    }
    visit(researchDir);
    if (!files.length) throw error;
  }
  return files.map(file => {
    const text = Fs.readFileSync(Path.join(researchDir, file), 'utf8');
    if (!file.endsWith('package.json')) return { file, text };
    return { file, text: Object.values(JSON.parse(text).scripts ?? {}).join('\n') };
  });
}

// The tests run with Vitest since #340: the local Stealth Score runners still ran Jest, which is no longer
// installed, so they ran no suite (#376)
test('no research script runs Jest', () => {
  const scripts = researchScripts();
  expect(scripts.map(x => x.file)).toContain('stealth-score/scripts/run-on-this-machine.sh');
  const runningJest = scripts.filter(x => /\bjest\b/.test(x.text)).map(x => x.file);
  expect(runningJest).toEqual([]);
});

test('the local runners run each suite with Vitest, as CI does', () => {
  for (const file of ['run-on-this-machine.sh', 'run-on-this-machine.ps1']) {
    const text = Fs.readFileSync(Path.join(researchDir, 'stealth-score/scripts', file), 'utf8');
    expect(text).toContain('pnpm exec vitest run "stealth-score/test/$suite.test.js"');
  }
});

// Runs the real script with a stand-in for node (the default Chrome's id, then the host names that don't resolve) and
// for pnpm (the suites): it prints the profiles folder it gets, seen from the folder it runs in.
describe.skipIf(process.platform === 'win32')('the local runner and its profiles', () => {
  const script = Path.join(researchDir, 'stealth-score/scripts/run-on-this-machine.sh');
  let dir: string;
  let env: NodeJS.ProcessEnv;

  const git = (cwd: string, ...args: string[]): void => {
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@localhost', ...args], {
      cwd,
      env,
      stdio: 'pipe',
    });
  };
  const addProfile = (root: string, browserId: string, content: string): void => {
    const profileDir = Path.join(root, 'profiles', `windows-11--${browserId}`);
    Fs.mkdirSync(profileDir, { recursive: true });
    Fs.writeFileSync(Path.join(profileDir, 'profile.json'), content);
  };
  const runScript = (browserId: string, options: { cwd?: string; profiles?: string } = {}) => {
    const output = execFileSync('bash', [script], {
      cwd: options.cwd ?? dir,
      env: {
        ...env,
        TEST_BROWSER_ID: browserId,
        ...(options.profiles ? { DA_PROFILES_DATA_DIR: options.profiles } : {}),
      },
      encoding: 'utf8',
      stdio: 'pipe',
    });
    const reports = /^Full reports .*: (.+)$/m.exec(output)![1];
    Fs.rmSync(reports, { recursive: true, force: true });
    return output;
  };

  beforeEach(() => {
    dir = Fs.mkdtempSync(Path.join(Fs.realpathSync(Os.tmpdir()), 'hero-run-on-this-machine-'));
    const bin = Path.join(dir, 'bin');
    Fs.mkdirSync(bin);
    const write = (name: string, text: string): void =>
      Fs.writeFileSync(Path.join(bin, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
    write('node', 'case "$2" in *defaultBrowserEngine*) echo "$TEST_BROWSER_ID";; *) echo;; esac');
    write(
      'pnpm',
      `cat "$DA_PROFILES_DATA_DIR/profiles/windows-11--$TEST_BROWSER_ID/profile.json"
touch "$HERO_STEALTH_SCORE_REPORTS/summary.txt" "$HERO_STEALTH_SCORE_REPORTS/doubleagent-summary.txt"`,
    );
    env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !key.startsWith('GIT_') && key !== 'DA_PROFILES_DATA_DIR',
      ),
    );
    env.PATH = `${bin}${Path.delimiter}${env.PATH}`;
  });

  afterEach(() => {
    Fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a relative DA_PROFILES_DATA_DIR means the same folder for the suites', () => {
    addProfile(Path.join(dir, 'data'), 'chrome-1-0', 'from the relative folder');
    Fs.mkdirSync(Path.join(dir, 'work'));
    const output = runScript('chrome-1-0', { cwd: Path.join(dir, 'work'), profiles: '../data' });
    expect(output).toContain('from the relative folder');
  });

  // a clone beside this repository would be used instead of the cached one
  test.skipIf(Fs.existsSync(Path.join(researchDir, '../../browser-profile-data/profiles')))(
    'the cached profiles follow the repository they come from',
    () => {
      const upstream = Path.join(dir, 'upstream');
      addProfile(upstream, 'chrome-1-0', 'first');
      git(dir, 'init', '--quiet', upstream);
      git(upstream, 'config', 'uploadpack.allowFilter', 'true');
      git(upstream, 'add', '.');
      git(upstream, 'commit', '--quiet', '-m', 'first');
      Object.assign(env, {
        XDG_CACHE_HOME: Path.join(dir, 'cache'),
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: `url.file://${upstream}.insteadOf`,
        GIT_CONFIG_VALUE_0: 'https://github.com/Stag-Org/browser-profile-data',
      });
      expect(runScript('chrome-1-0')).toContain('first');

      addProfile(upstream, 'chrome-1-0', 'corrected');
      addProfile(upstream, 'chrome-2-0', 'new Chrome');
      git(upstream, 'add', '.');
      git(upstream, 'commit', '--quiet', '-m', 'second');
      expect(runScript('chrome-1-0')).toContain('corrected');
      expect(runScript('chrome-2-0')).toContain('new Chrome');
    },
  );
});
