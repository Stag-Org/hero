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
const { readPublishedPackages } = require('../../tools/repo-tools/releaseVersionCheck');
const root = path.resolve(__dirname, '../..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
const step = workflow
  .split('- name: The version is new')[1]
  .split('run: |')[1]
  .split('\n      - name:')[0];
function run(t, env = {}) {
  const { dir, write, read } = fixture(t);
  const registry = `#!/bin/sh
echo "$2" >> "$HOME/views"
case "$mode" in
 failure) echo '{"error":{"code":"ETIMEDOUT"}}';exit 1;;
 missing) echo '{"error":{"code":"E404"}}';exit 1;;
 broken) echo 'invalid';exit 0;;
esac
if [ "$3" = version ]; then [ "$2" = "$collision@$VERSION" ];exit;fi
if [ "$2" = "$collision" ]; then echo '["1.0.0","1.0.1"]'; else echo '["1.0.0"]'; fi
`;
  write('views', '');
  write('git', '#!/bin/sh\nexit "$tagStatus"\n');
  for (const name of ['npm', 'pnpm']) write(name, registry);
  for (const name of ['git', 'npm', 'pnpm']) fs.chmodSync(path.join(dir, name), 0o755);
  const result = spawnSync('bash', ['-eo', 'pipefail', '-c', step], {
    cwd: root,
    encoding: 'utf8',
    env: {
      HOME: dir,
      VERSION: '1.0.1',
      PATH: dir + path.delimiter + process.env.PATH,
      tagStatus: '2',
      ...env,
    },
  });
  return { ...result, views: read('views').trim().split('\n').filter(Boolean) };
}
test('lookup failed is distinct from no matching tag', t => {
  const result = run(t, { tagStatus: '128' });
  assert.equal(result.status, 1);
  assert.equal(result.views.length, 0);
});
test('existing tag stops before package checks', t => {
  const result = run(t, { tagStatus: '0' });
  assert.equal(result.status, 1);
  assert.equal(result.views.length, 0);
});
test('a collision in a private-in-source workspace stops publication', t => {
  const result = run(t, { collision: '@stag-org/commons' });
  assert.equal(result.status, 1);
  assert.match(result.stdout + result.stderr, /@stag-org\/commons/);
});
test('fresh release checks exactly the publication inventory', t => {
  const result = run(t);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(
    result.views.sort(),
    readPublishedPackages(root)
      .map(x => x.manifest.name)
      .sort(),
  );
});
test('a new package may have no registry history', t =>
  assert.equal(run(t, { mode: 'missing' }).status, 0));
for (const mode of ['failure', 'broken'])
  test('reject an inconclusive registry lookup: ' + mode, t => {
    assert.equal(run(t, { mode }).status, 1);
  });
