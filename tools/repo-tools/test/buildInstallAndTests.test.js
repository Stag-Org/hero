// node --test tools/repo-tools/test/*.test.js
const assert = require('node:assert/strict');
const Fs = require('node:fs');
const Path = require('node:path');
const { test } = require('node:test');
const { narrowImporters } = require('../buildLockfile');

const repoRoot = Path.resolve(__dirname, '../../..');

const lockfile = `---
lockfileVersion: '9.0'

importers:

  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm:
        specifier: '12'
        version: 12.29.0

---
lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    dependencies:
      tslib:
        specifier: ^2.8.0
        version: 2.8.1
    devDependencies:
      '@commitlint/cli':
        specifier: ^18.6.0
        version: 18.6.1(@types/node@18.19.54)
      cross-env:
        specifier: ^7.0.3
        version: 7.0.3
      jest:
        specifier: ^29.7.0
        version: 29.7.0(@types/node@18.19.54)

  client:
    devDependencies:
      prettier:
        specifier: ^3.3.3
        version: 3.3.3

  core:
    dependencies:
      ws:
        specifier: ^8.18.0
        version: 8.18.0

packages:

  '@commitlint/cli@18.6.1':
    resolution: {integrity: sha512-x}
`;

void test("the build lockfile keeps only the dependencies the build's package.json files declare (#251)", () => {
  const packageJsons = {
    '.': {
      dependencies: { tslib: '^2.8.0' },
      devDependencies: { jest: '^29.7.0', 'cross-env': '^7.0.3' },
    },
    client: { devDependencies: {} },
  };
  const narrowed = narrowImporters(lockfile, importer => packageJsons[importer]);

  // the repository's own tools are gone from the root; what the build declares stays, with its lines
  assert.ok(!narrowed.includes("'@commitlint/cli':\n"));
  assert.ok(
    narrowed.includes(
      '      jest:\n        specifier: ^29.7.0\n        version: 29.7.0(@types/node@18.19.54)\n',
    ),
  );
  assert.ok(narrowed.includes('      cross-env:\n        specifier: ^7.0.3\n'));
  assert.ok(narrowed.includes('    dependencies:\n      tslib:\n'));
  // a section left with nothing goes, with its heading
  assert.ok(narrowed.includes('  client:\n\n  core:\n'));
  // an importer with no build package.json, the pnpm document and the packages are kept as they are
  assert.ok(
    narrowed.includes('  core:\n    dependencies:\n      ws:\n        specifier: ^8.18.0\n'),
  );
  assert.ok(
    narrowed.includes("    packageManagerDependencies:\n      pnpm:\n        specifier: '12'\n"),
  );
  assert.ok(narrowed.includes("  '@commitlint/cli@18.6.1':\n    resolution:"));
});

void test('the lockfile pins each dependency of the root package.json with its range (#251)', () => {
  // the repository builds and tests in place (#59), so the root install is the one CI and the hooks use
  const root = JSON.parse(Fs.readFileSync(Path.join(repoRoot, 'package.json'), 'utf8'));
  const narrowed = narrowImporters(
    Fs.readFileSync(Path.join(repoRoot, 'pnpm-lock.yaml'), 'utf8'),
    importer => (importer === '.' ? root : undefined),
  );
  // pnpm may include a separate package-manager document. Only inspect root importer blocks.
  const rootImporters = [...narrowed.matchAll(/^ {2}\.:\n((?:(?: {4}.*)?\n)*)/gm)].map(
    match => match[1],
  );
  assert.ok(rootImporters.length);
  for (const section of ['dependencies', 'devDependencies']) {
    const sections = rootImporters.map(
      block => block.split('    ' + section + ':\n')[1]?.split(/\n {4}\S/)[0] ?? '',
    );
    for (const [name, range] of Object.entries(root[section] ?? {})) {
      const key = /^[\w-]+$/.test(name) ? name : `'${name}'`;
      assert.ok(
        sections.some(block => block.includes(`      ${key}:\n        specifier: ${range}\n`)),
        `${section} ${name}@${range} is not in pnpm-lock.yaml with that range`,
      );
    }
  }
});

void test('the build installs exactly what the lockfile pins (#251)', () => {
  const { scripts } = JSON.parse(Fs.readFileSync(Path.join(repoRoot, 'package.json'), 'utf8'));
  for (const name of ['build', 'build:simple']) {
    assert.match(scripts[name], /^pnpm install --frozen-lockfile &&/, name);
    assert.doesNotMatch(scripts[name], /--no-frozen-lockfile/, name);
  }
});

void test('a test file that leaves a handle open fails (#251)', () => {
  // Under Jest the runs went without --forceExit, so an open socket kept CI running. Vitest ends each file's
  // process regardless, so the per-test setup fails the file instead.
  const setup = Fs.readFileSync(Path.join(repoRoot, 'vitest.setupPerTest.js'), 'utf8');
  assert.match(setup, /getActiveResourcesInfo/);
  assert.match(setup, /The test file left open/);
  const workflow = Fs.readFileSync(
    Path.join(repoRoot, '.github/workflows/lint-and-test.yml'),
    'utf8',
  );
  const runs = workflow
    .split('\n')
    .filter(line => /\bvitest\b/.test(line) && !line.trim().startsWith('#'));
  assert.ok(runs.length >= 3, 'lint-and-test.yml runs Vitest');
  for (const line of runs)
    assert.doesNotMatch(line, /--dangerouslyIgnoreUnhandledErrors|--passWithNoTests/, line.trim());
});
