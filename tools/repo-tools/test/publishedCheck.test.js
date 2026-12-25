// node --test tools/repo-tools/test/publishedCheck.test.js
const assert = require('node:assert/strict');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
const { test } = require('node:test');
const { packageDifferences } = require('../publishedCheck');

function packageDir(files) {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'published-check-'));
  for (const [file, contents] of Object.entries(files)) {
    Fs.mkdirSync(Path.dirname(Path.join(dir, file)), { recursive: true });
    Fs.writeFileSync(Path.join(dir, file), contents);
  }
  return dir;
}

void test('the same files, with package.json differing in whitespace only, are the same package', () => {
  const published = packageDir({
    'package.json': '{"name":"a","version":"1.0.0"}',
    'bin/x.js': 'x',
  });
  const local = packageDir({
    'package.json': '{\n  "name": "a",\n  "version": "1.0.0"\n}\n',
    'bin/x.js': 'x',
  });
  assert.deepEqual(packageDifferences(published, local), []);
});

void test('lists changed, added and removed files', () => {
  const published = packageDir({ 'package.json': '{}', 'a.js': 'old', 'gone.js': '' });
  const local = packageDir({ 'package.json': '{}', 'a.js': 'new', 'bin/new.js': '' });
  assert.deepEqual(packageDifferences(published, local), [
    'gone.js: only in the published package',
    'a.js: differs from the published package',
    'bin/new.js: only in this folder',
  ]);
});
