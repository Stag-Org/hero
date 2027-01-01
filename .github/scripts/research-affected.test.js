// node --test .github/scripts/*.test.js
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
const { test } = require('node:test');
const { researchAffected, linkedProductDirs } = require('./research-affected');

void test('the research job runs for research/, the emulator data and the root build setup (#59)', () => {
  assert.equal(researchAffected(['research/double-agent/collect/lib/Session.ts']), true);
  assert.equal(researchAffected(['emulator-data']), true);
  assert.equal(researchAffected(['pnpm-lock.yaml']), true);
  assert.equal(researchAffected(['tsconfig.json']), true);
  assert.equal(researchAffected(['scripts/remove-stale-output.js']), true);
});

void test('it runs for the source of a product package research/ links, or one those depend on (#59)', () => {
  const dirs = linkedProductDirs();
  // linked: client is @stag-org/hero; net comes in through core's dependencies
  assert.ok(dirs.includes('client') && dirs.includes('net'), dirs.join(' '));
  assert.equal(researchAffected(['core/lib/Session.ts']), true);
  assert.equal(researchAffected(['net/lib/TypeSerializer.ts']), true);
});

void test("it skips a change to product tests, docs, or packages research/ doesn't use (#59)", () => {
  assert.equal(researchAffected(['core/test/basic.test.ts', 'client/README.md']), false);
  assert.equal(researchAffected(['end-to-end/test/stealthLeaks.test.ts']), false);
  assert.equal(researchAffected(['docs/overview/arch.md', 'playground/index.ts']), false);
});

void test("a file moved out of research/ runs the research job: Lint and Test's diff lists the old path too (#365)", () => {
  const workflow = Fs.readFileSync(
    Path.join(__dirname, '..', 'workflows', 'lint-and-test.yml'),
    'utf8',
  );
  const diff = /(git diff --name-only [^>\n]+) > "\$files"/.exec(workflow)?.[1];
  assert.ok(diff, "lint-and-test.yml's changes job has no git diff");

  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'research-move-'));
  try {
    const git = (...args) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd: dir,
        encoding: 'utf8',
      });
    git('init', '-q', '-b', 'main');
    Fs.mkdirSync(Path.join(dir, 'research', 'x', 'lib'), { recursive: true });
    Fs.writeFileSync(Path.join(dir, 'research', 'x', 'lib', 'a.ts'), 'export const a = 1;\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    const base = git('rev-parse', 'HEAD').trim();
    Fs.mkdirSync(Path.join(dir, 'tools'));
    git('mv', 'research/x/lib/a.ts', 'tools/a.ts');
    git('commit', '-q', '-m', 'move');
    const head = git('rev-parse', 'HEAD').trim();

    // the workflow's own command, as its step runs it
    const files = execFileSync('bash', ['-c', diff], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, BASE: base, HEAD: head },
    });
    const affected = execFileSync(
      process.execPath,
      [Path.join(__dirname, 'research-affected.js'), '--null'],
      {
        input: files,
        encoding: 'utf8',
      },
    );
    assert.equal(affected.trim(), 'true', files);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
