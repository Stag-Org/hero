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

void test("the lockfile pins each dependency of the build's root package.json with its range (#251)", () => {
  const root = JSON.parse(Fs.readFileSync(Path.join(repoRoot, 'package.json'), 'utf8'));
  const overrides = JSON.parse(Fs.readFileSync(Path.join(repoRoot, 'package.build.json'), 'utf8'));
  // as transformPackageJsons writes build/package.json
  const buildRoot = { ...root, ...overrides };
  const narrowed = narrowImporters(
    Fs.readFileSync(Path.join(repoRoot, 'pnpm-lock.yaml'), 'utf8'),
    importer => (importer === '.' ? buildRoot : undefined),
  );
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, range] of Object.entries(buildRoot[section] ?? {})) {
      const key = /^[\w-]+$/.test(name) ? name : `'${name}'`;
      assert.ok(
        narrowed.includes(`      ${key}:\n        specifier: ${range}\n`),
        `${section} ${name}@${range} is not in pnpm-lock.yaml with that range`,
      );
    }
  }
});

void test('the build folder installs exactly what the lockfile pins (#251)', () => {
  const { scripts } = JSON.parse(Fs.readFileSync(Path.join(repoRoot, 'package.json'), 'utf8'));
  for (const name of ['build', 'build:simple']) {
    const inBuild = scripts[name].split('cd ./build')[1];
    assert.ok(inBuild, `${name} installs in ./build`);
    assert.match(inBuild, /pnpm install --frozen-lockfile/, name);
    assert.doesNotMatch(inBuild, /--no-frozen-lockfile/, name);
  }
});

void test('tests run without --forceExit, so a handle a test leaves open shows (#251)', () => {
  const { scripts } = JSON.parse(Fs.readFileSync(Path.join(repoRoot, 'package.json'), 'utf8'));
  assert.doesNotMatch(scripts['test:build'], /--forceExit/);
  const workflow = Fs.readFileSync(
    Path.join(repoRoot, '.github/workflows/lint-and-test.yml'),
    'utf8',
  );
  const jestRuns = workflow
    .split('\n')
    .filter(line => /\bjest\b/.test(line) && !line.trim().startsWith('#'));
  assert.ok(jestRuns.length >= 3, 'lint-and-test.yml runs Jest');
  for (const line of jestRuns) assert.doesNotMatch(line, /--forceExit/, line.trim());
});
