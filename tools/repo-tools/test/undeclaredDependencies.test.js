// node --test tools/repo-tools/test/undeclaredDependencies.test.js
const assert = require('node:assert/strict');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
const { test } = require('node:test');
const { undeclaredDependencies, packageName } = require('../undeclaredDependencies');

function project(files) {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'undeclared-'));
  for (const [file, contents] of Object.entries(files)) {
    Fs.mkdirSync(Path.dirname(Path.join(dir, file)), { recursive: true });
    Fs.writeFileSync(
      Path.join(dir, file),
      typeof contents === 'string' ? contents : JSON.stringify(contents),
    );
  }
  return dir;
}

void test('packageName: scoped, unscoped, subpaths, builtins and paths', () => {
  assert.equal(packageName('@scope/name/lib/x'), '@scope/name');
  assert.equal(packageName('name/sub'), 'name');
  assert.equal(packageName('fs'), undefined);
  assert.equal(packageName('node:fs'), undefined);
  assert.equal(packageName('./x'), undefined);
});

void test('lists undeclared imports per package; declared, @types-typed and optional ones pass', () => {
  const dir = project({
    'pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
    'packages/a/package.json': {
      name: 'a',
      dependencies: { declared: '1' },
      devDependencies: { '@types/typed': '1', '@types/scope__typed': '1' },
      optionalImports: ['optional'],
    },
    'packages/a/index.ts': [
      "import x from 'declared/sub';",
      "import type T from 'typed';",
      "import type S from '@scope/typed';",
      "import * as Fs from 'fs';",
      "const o = require('optional');",
      "import y from './local';",
      "// import z from 'commented';",
      'const t = require(`template-${1}`);',
      "export * from '@scope/missing/lib/x';",
    ].join('\n'),
    'packages/a/test/a.test.ts': "import m from 'missing-in-test';",
    'packages/a/build/skipped.js': "require('in-build');",
    'packages/b/package.json': { name: 'b' },
    'packages/b/index.js': "module.exports = require('b-missing');",
  });
  assert.deepEqual(undeclaredDependencies(dir), {
    'packages/a': { '@scope/missing': ['index.ts'], 'missing-in-test': ['test/a.test.ts'] },
    'packages/b': { 'b-missing': ['index.js'] },
  });
});

void test('a TypeScript import of an untyped package needs its @types package, when the repository has one', () => {
  const dir = project({
    'pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
    'packages/a/package.json': { name: 'a', dependencies: { untyped: '1', typed: '1' } },
    'packages/a/index.ts': "import u from 'untyped';\nimport t from 'typed';",
    'packages/a/script.js': "require('untyped');",
    'packages/a/node_modules/untyped/package.json': { name: 'untyped', main: 'index.js' },
    'packages/a/node_modules/typed/package.json': { name: 'typed', types: 'index.d.ts' },
    'packages/b/package.json': { name: 'b', devDependencies: { '@types/untyped': '1' } },
  });
  assert.deepEqual(undeclaredDependencies(dir), {
    'packages/a': { '@types/untyped': ['index.ts'] },
  });
});

void test('files no workspace package owns are checked against the root package.json', () => {
  const dir = project({
    'package.json': { name: 'root', devDependencies: { 'root-declared': '1' } },
    'pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
    'scripts/tool.js': "require('root-declared');\nrequire('root-missing');",
    'packages/a/package.json': { name: 'a' },
    'packages/a/index.js': "require('a-missing');",
    // another project, with its own manifest (and its own check)
    'research/package.json': { name: 'research' },
    'research/tool.js': "require('research-missing');",
    // runs inside the Docker image, which installs its own packages
    'docker/server.js': "require('docker-only');",
  });
  assert.deepEqual(undeclaredDependencies(dir), {
    '.': { 'root-missing': ['scripts/tool.js'] },
    'packages/a': { 'a-missing': ['index.js'] },
  });
});

void test('code in a data folder is checked', () => {
  const dir = project({
    'pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
    'packages/a/package.json': { name: 'a' },
    'packages/a/data/index.ts': "import x from 'data-missing';",
    'packages/a/data/browsers.json': '{}',
  });
  assert.deepEqual(undeclaredDependencies(dir), {
    'packages/a': { 'data-missing': ['data/index.ts'] },
  });
});
