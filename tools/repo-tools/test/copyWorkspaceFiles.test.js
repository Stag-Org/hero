// node --test tools/repo-tools/test/*.test.js
const assert = require('node:assert/strict');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
const { test } = require('node:test');
const copyWorkspace = require('../copyWorkspaceFiles');

void test('the build copy takes dotfiles and leaves out node_modules (#253)', async () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'distribution-copy-workspace-'));
  try {
    const write = path => {
      Fs.mkdirSync(Path.dirname(Path.join(dir, path)), { recursive: true });
      Fs.writeFileSync(Path.join(dir, path), '{}');
    };
    write('pnpm-workspace.yaml');
    Fs.writeFileSync(Path.join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - pkg\n');
    write('package.json');
    write('pkg/package.json');
    write('pkg/lib/data.json');
    write('pkg/test/fixtures/.env.test');
    write('pkg/node_modules/.package-lock.json');

    // the globs are relative to the working folder, as when the build runs it from the repository root
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      await copyWorkspace({}, dir, Path.join(dir, 'build'));
    } finally {
      process.chdir(cwd);
    }
    const copied = path => Fs.existsSync(Path.join(dir, 'build', path));
    assert.ok(copied('pkg/lib/data.json'));
    assert.ok(copied('pkg/test/fixtures/.env.test'));
    assert.ok(!copied('pkg/node_modules/.package-lock.json'));
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

void test('rejects a failed workspace copy', async () => {
  const dependency = require.cache[require.resolve('copyfiles')];
  const original = dependency.exports;
  const id = require.resolve('../copyWorkspaceFiles');
  const cached = require.cache[id];
  try {
    dependency.exports = (_files, _options, done) => setImmediate(done, new Error('copy failed'));
    delete require.cache[id];
    const copy = require(id);
    await assert.rejects(copy({}, Path.resolve(__dirname, '../../..'), 'build'), /copy failed/);
  } finally {
    dependency.exports = original;
    require.cache[id] = cached;
  }
});
