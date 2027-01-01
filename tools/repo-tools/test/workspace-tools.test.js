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
const {
  readWorkspaceGlobs,
  transformWorkspaceFile,
  writeWorkspacePackages,
} = require('../workspaces');
const versionCheck = path.resolve(__dirname, '../bin/version-check.js');
function mismatch(t, field, file = 'package.json') {
  const f = fixture(t);
  f.write('pnpm-workspace.yaml', 'packages:\n  - packages/*\n');
  f.write('package.json', { name: 'fixture', private: true });
  f.write('packages/lib/package.json', { name: 'lib', version: '1.0.0' });
  f.write('packages/app/package.json', { name: 'app', version: '1.0.0' });
  const target = 'packages/app/' + file;
  f.write(target, { name: 'app', version: '1.0.0', [field]: { lib: '0.9.0' } });
  return { cwd: f.dir, read: () => f.read(target) };
}
test('the root version check reports a mismatch and preserves the manifest', t => {
  const { cwd, read } = mismatch(t, 'dependencies');
  const before = read();
  const { scripts } = require('../../../package.json');
  const [node, bin, ...args] = scripts['version:check'].split(' ');
  assert.equal(node, 'node');
  const output = spawnSync(process.execPath, [path.resolve(__dirname, '../../..', bin), ...args], {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(output.status, 1, output.stdout);
  assert.equal(read(), before);
});
for (const file of ['package.json', 'package.build.json', 'package.dist.json']) {
  test('optional dependencies in ' + file + ' are checked and repaired only on request', t => {
    const { cwd, read } = mismatch(t, 'optionalDependencies', file);
    const before = read();
    assert.equal(spawnSync(process.execPath, [versionCheck], { cwd }).status, 1);
    assert.equal(read(), before);
    assert.equal(spawnSync(process.execPath, [versionCheck, 'fix'], { cwd }).status, 0);
    assert.equal(JSON.parse(read()).optionalDependencies.lib, '1.0.0');
  });
}
test('column-one entries survive reading, transformation and replacement', t => {
  const { dir, write, read } = fixture(t);
  const name = 'pnpm-workspace.yaml';
  write(name, "packages:\r\n- 'a' # keep\r\n# between\r\n- b\r\nother:\r\n  - unrelated\r\n");
  assert.deepEqual(readWorkspaceGlobs(dir), ['a', 'b']);
  transformWorkspaceFile(dir, x => 'out/' + x);
  assert.deepEqual(readWorkspaceGlobs(dir), ['out/a', 'out/b']);
  assert.match(read(name), /- 'out\/a' # keep/);
  writeWorkspacePackages(dir, ['new']);
  assert.deepEqual(readWorkspaceGlobs(dir), ['new']);
  assert.ok(read(name).includes('other:\r\n  - unrelated'));
});
test('adjust paths relative to the build root even under a builder directory', t => {
  const { dir, write, read } = fixture(t, 'builder-');
  write('probe-data/sample', 'data');
  const file = 'build/config/paths.json';
  write(file, { sample: '../probe-data/sample' });
  const run = () =>
    spawnSync(process.execPath, [path.resolve(__dirname, '../adjustPaths.js')], { cwd: dir });
  assert.equal(run().status, 0);
  const once = read(file);
  assert.equal(
    path.resolve(dir, 'build/config', JSON.parse(once).sample),
    path.join(dir, 'probe-data/sample'),
  );
  assert.equal(run().status, 0);
  assert.equal(read(file), once);
});
