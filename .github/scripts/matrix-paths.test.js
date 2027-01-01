const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { test } = require('node:test');

function fixture(t, prefix = 'hero-tools-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function write(file, value) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
  }
  return { dir, write, read: file => fs.readFileSync(path.join(dir, file), 'utf8') };
}
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/lint-and-test.yml'), 'utf8');

function change(t, before, after) {
  const { dir, write, read } = fixture(t);
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.org', ...args], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
  git('init', '-q');
  write(before, 'sample\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  if (before !== after) fs.unlinkSync(path.join(dir, before));
  write(after, before === after ? 'changed\n' : 'sample\n');
  git('add', '-A');
  git('commit', '-qm', 'change');
  const head = git('rev-parse', 'HEAD');
  return {
    release() {
      // Only the parent has a passing matrix. No remote repository is involved.
      write(
        'bin/gh',
        `#!/bin/sh
case "$*" in
 *head_sha=*) echo '[]';;
 *) echo '[{"head_sha":"${base}"}]';;
esac`,
      );
      fs.chmodSync(path.join(dir, 'bin/gh'), 0o755);
      return spawnSync(process.execPath, [path.join(__dirname, 'release-tested-commit.js'), head], {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: path.join(dir, 'bin') + path.delimiter + process.env.PATH,
          GITHUB_REPOSITORY: 'example/project',
        },
      });
    },
    matrix() {
      const block = workflow
        .split('      - id: diff')[1]
        .split('        run: |')[1]
        .split('\n  research:')[0];
      const script = block.replace(/^ {10}/gm, '');
      execFileSync('bash', ['-eo', 'pipefail', '-c', script], {
        cwd: root,
        env: {
          ...process.env,
          GIT_DIR: path.join(dir, '.git'),
          GIT_WORK_TREE: dir,
          EVENT: 'pull_request',
          ACTION: 'synchronize',
          BASE: base,
          HEAD: head,
          RUNNER_TEMP: dir,
          GITHUB_OUTPUT: path.join(dir, 'outputs'),
          GITHUB_STEP_SUMMARY: path.join(dir, 'summary'),
        },
      });
      return read('outputs');
    },
  };
}

test('a source file renamed to Markdown still removes code', t => {
  const run = change(t, 'client/foo.ts', 'docs/foo.md').release();
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stdout, /client\/foo\.ts/);
});
test('a Unicode documentation filename remains documentation', t => {
  const file = 'docs/café.md';
  const run = change(t, file, file).release();
  assert.equal(run.status, 0, run.stdout + run.stderr);
});
test('Unicode filenames keep their project prefix', t => {
  const file = 'research/tests/café.test.ts';
  assert.match(change(t, file, file).matrix(), /research=true/);
});
test('the package README participates in the matrix and release checks', t => {
  const file = 'tools/repo-tools/README.md';
  const fixtureChange = change(t, file, file);
  assert.match(fixtureChange.matrix(), /tests=true/);
  assert.equal(fixtureChange.release().status, 1);
});
test('ordinary documentation remains skippable', t => {
  const file = 'docs/normal.md';
  const doc = change(t, file, file);
  assert.match(doc.matrix(), /tests=false/);
  assert.equal(doc.release().status, 0);
});
