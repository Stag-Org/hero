// node --test .github/scripts/release-tested-commit.test.js
const assert = require('node:assert/strict');
const Fs = require('node:fs');
const Path = require('node:path');
const { test } = require('node:test');

const { readPushPaths, globToRegExp, decide } = require('./release-tested-commit');

const testMatrix = Fs.readFileSync(
  Path.join(__dirname, '..', 'workflows', 'lint-and-test.yml'),
  'utf8',
);

void test("reads the Test Matrix's push paths, not the pull request's", () => {
  assert.deepEqual(readPushPaths(testMatrix), [
    '**',
    '!**/*.md',
    '!docs/links.yaml',
    'tools/repo-tools/**',
  ]);
  const yaml = [
    'name: x',
    'on:',
    '  pull_request:',
    '    paths:',
    "      - 'pr-only/**'",
    '  push:',
    '    branches: [main]',
    '    paths:',
    "      - '**'",
    "      - '!**/*.md' # docs",
    '      - "a/b.txt"',
    '  schedule:',
    "    - cron: '0 6 * * 1'",
    'jobs:',
  ].join('\n');
  assert.deepEqual(readPushPaths(yaml), ['**', '!**/*.md', 'a/b.txt']);
  assert.deepEqual(readPushPaths('on:\n  push:\n    branches: [main]\njobs:\n'), ['**']);
});

void test('path filters match the way GitHub matches them', () => {
  const md = globToRegExp('**/*.md');
  for (const file of ['README.md', 'docs/a.md', 'a/b/c/CHANGELOG.md'])
    assert.ok(md.test(file), file);
  for (const file of ['README.mdx', 'a.md/x.ts', 'docs/a.md.ts']) assert.ok(!md.test(file), file);
  const links = globToRegExp('docs/links.yaml');
  assert.ok(links.test('docs/links.yaml'));
  assert.ok(!links.test('x/docs/links.yaml'));
  assert.ok(!links.test('docs/linksXyaml'));
  assert.ok(globToRegExp('docs/*').test('docs/a.ts'));
  assert.ok(!globToRegExp('docs/*').test('docs/a/b.ts'));
  assert.ok(globToRegExp('docs/**').test('docs/a/b.ts'));
  assert.throws(() => globToRegExp('!docs/**'), /unsupported/);
  assert.throws(() => globToRegExp('docs/?.md'), /unsupported/);
});

const paths = ['**', '!**/*.md', '!docs/links.yaml', 'tools/repo-tools/**'];
const line = ['c3', 'c2', 'c1', 'c0']; // newest first

void test('a commit with its own Test Matrix run is releasable only when that run passed', () => {
  const base = {
    sha: 'c3',
    firstParents: line,
    passed: new Set(['c2']),
    changedFiles: () => [],
    paths,
  };
  assert.equal(
    decide({ ...base, runForSha: { status: 'completed', conclusion: 'success' } }).ok,
    true,
  );
  for (const conclusion of ['failure', 'cancelled', 'skipped', 'timed_out']) {
    const result = decide({ ...base, runForSha: { status: 'completed', conclusion } });
    assert.equal(result.ok, false, conclusion);
    assert.match(result.message, new RegExp(`'${conclusion}'`));
  }
  // a failed run isn't excused by an earlier commit that passed
  assert.equal(
    decide({ ...base, runForSha: { status: 'completed', conclusion: 'failure' } }).ok,
    false,
  );
  const running = decide({ ...base, runForSha: { status: 'in_progress', conclusion: null } });
  assert.equal(running.ok, false);
  assert.match(running.message, /still in_progress/);
});

void test('a Markdown-only commit is releasable from the last commit whose run passed', () => {
  const asked = [];
  const result = decide({
    sha: 'c3',
    runForSha: null,
    firstParents: line,
    passed: new Set(['c1', 'c0']),
    changedFiles: base => {
      asked.push(base);
      return ['CHANGELOG.md', 'docs/links.yaml', 'docs/guide/x.md'];
    },
    paths,
  });
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(asked, ['c1']); // the nearest one, not an older one
  assert.match(result.message, /since c1/);
});

void test('a commit without a run is refused when code changed since the last run that passed', () => {
  const result = decide({
    sha: 'c3',
    runForSha: null,
    firstParents: line,
    passed: new Set(['c1']),
    changedFiles: () => ['CHANGELOG.md', 'core/lib/Session.ts', 'package.json'],
    paths,
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /core\/lib\/Session\.ts, package\.json$/);
  assert.doesNotMatch(result.message, /CHANGELOG/);
});

void test('a commit without a run is refused when no earlier commit passed', () => {
  const result = decide({
    sha: 'c3',
    runForSha: null,
    firstParents: line,
    passed: new Set(['c3', 'other']), // its own sha doesn't count without a run, nor commits off the line
    changedFiles: () => assert.fail('no base to compare with'),
    paths,
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /none of the 3 commits before it/);
});
