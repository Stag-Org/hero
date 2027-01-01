// node --test tools/repo-tools/test/releaseVersionCheck.test.js
//
// fixtures/release-versions is a monorepo at version 1.0.0 (lerna.json) whose root has no version, like
// this repository's, and whose tools/repo-tools has its own. @fixture/matching is right;
// @fixture/behind and @fixture/private-in-source (private in package.json, published through
// package.dist.json, like commons and net) are not; @fixture/private is never published.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const Path = require('node:path');
const { test } = require('node:test');

const bin = Path.join(__dirname, '..', 'bin', 'release-version-check.js');
const fixtureDir = Path.join(__dirname, 'fixtures', 'release-versions');

function run(...args) {
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: fixtureDir,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_ACTIONS: '' },
  });
}

void test('lists every published package without the release version, and fails', () => {
  const { status, stdout, stderr } = run();
  assert.equal(stderr, '');
  assert.deepEqual(stdout.trim().split('\n'), [
    'packages/behind/package.json: @fixture/behind is 0.9.0, not 1.0.0',
    'packages/behind/package.json: @fixture/behind has @fixture/matching 0.9.0 in dependencies, not 1.0.0',
    'packages/private-in-source/package.json: @fixture/private-in-source is 0.9.0, not 1.0.0',
  ]);
  assert.equal(status, 1);
});

void test('checks the version it is given instead of lerna.json', () => {
  const { status, stdout } = run('0.9.0');
  assert.deepEqual(stdout.trim().split('\n'), [
    'packages/matching/package.json: @fixture/matching is 1.0.0, not 0.9.0',
  ]);
  assert.equal(status, 1);
});

void test('a missing built workspace blocks promotion', () => {
  const { checkReleaseVersions } = require('../releaseVersionCheck');
  assert.throws(
    () => checkReleaseVersions(fixtureDir, '1.0.0', Path.join(fixtureDir, 'absent')),
    /Missing or mismatched built package/,
  );
});
