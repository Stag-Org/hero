import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Path from 'path';

const researchDir = Path.resolve(__dirname, '../..');

// research's tracked shell scripts, PowerShell scripts and package.json scripts
function researchScripts(): { file: string; text: string }[] {
  // without git's own variables: a hook (pre-push) sets GIT_DIR, and git then lists from the repository's top, not cwd
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
  );
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.sh', '*.ps1', '*package.json'], {
    cwd: researchDir,
    encoding: 'utf8',
    env,
  })
    .split('\0')
    .filter(Boolean);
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
