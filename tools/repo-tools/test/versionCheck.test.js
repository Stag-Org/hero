// node --test tools/repo-tools/test/*.test.js
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
const { test } = require('node:test');

const bin = Path.join(__dirname, '..', 'bin', 'version-check.js');

// a workspace whose app depends on an older version of its lib
function workspace() {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'version-check-'));
  const write = (path, value) => {
    Fs.mkdirSync(Path.dirname(Path.join(dir, path)), { recursive: true });
    Fs.writeFileSync(
      Path.join(dir, path),
      typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`,
    );
  };
  write('pnpm-workspace.yaml', 'packages:\n  - packages/*\n');
  write('package.json', { name: 'root', private: true });
  write('packages/lib/package.json', { name: '@fixture/lib', version: '1.0.0' });
  write('packages/app/package.json', {
    name: '@fixture/app',
    version: '1.0.0',
    dependencies: { '@fixture/lib': '0.9.0' },
  });
  return dir;
}

const appVersion = dir =>
  JSON.parse(Fs.readFileSync(Path.join(dir, 'packages/app/package.json'), 'utf8')).dependencies[
    '@fixture/lib'
  ];

void test('a check fails on a mismatch and leaves the manifests alone (#248)', () => {
  const dir = workspace();
  try {
    const before = Fs.readFileSync(Path.join(dir, 'packages/app/package.json'), 'utf8');
    const { status, stdout } = spawnSync(process.execPath, [bin], { cwd: dir, encoding: 'utf8' });
    assert.equal(status, 1);
    assert.match(
      stdout,
      /MISMATCHED dependency version for @fixture\/lib \(0\.9\.0 should be 1\.0\.0\)/,
    );
    assert.equal(Fs.readFileSync(Path.join(dir, 'packages/app/package.json'), 'utf8'), before);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

void test('"fix" updates the dependency and passes', () => {
  const dir = workspace();
  try {
    const { status } = spawnSync(process.execPath, [bin, 'fix'], { cwd: dir, encoding: 'utf8' });
    assert.equal(status, 0);
    assert.equal(appVersion(dir), '1.0.0');
    // and a check passes afterwards
    assert.equal(spawnSync(process.execPath, [bin], { cwd: dir }).status, 0);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

void test('version-bump fails when its child process fails (#248)', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'version-bump-'));
  try {
    // not a workspace: the bump runs "pnpm version", here a stub that fails
    Fs.writeFileSync(Path.join(dir, 'package.json'), '{"name":"single","version":"1.0.0"}\n');
    const binDir = Path.join(dir, 'bin');
    Fs.mkdirSync(binDir);
    Fs.writeFileSync(Path.join(binDir, 'pnpm'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    const { status } = spawnSync(
      process.execPath,
      [Path.join(__dirname, '..', 'bin', 'version-bump.js')],
      {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, PATH: `${binDir}${Path.delimiter}${process.env.PATH}` },
      },
    );
    assert.notEqual(status, 0);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
