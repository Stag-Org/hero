// node --test scripts/*.test.js
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
const { test } = require('node:test');
const { removeStaleOutput, recordOutputs } = require('./remove-stale-output');

// a repository with the root .gitignore's patterns, holding the given tracked files, compiled the way tsc does
function repo(tracked) {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'remove-stale-output-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], {
      cwd: dir,
      stdio: 'pipe',
    });
  git('init', '-q');
  write(dir, '.gitignore', 'node_modules\nbuild\n*.js\n*.js.map\n*.d.ts\n');
  for (const file of tracked) write(dir, file, 'export {};\n');
  git('add', '-A');
  git('commit', '-q', '--no-verify', '--no-gpg-sign', '-m', 'sources');
  return { dir, git };
}

function write(dir, file, contents) {
  Fs.mkdirSync(Path.dirname(Path.join(dir, file)), { recursive: true });
  Fs.writeFileSync(Path.join(dir, file), contents);
}

// what tsc writes for x.ts with source maps on
function compile(dir, base) {
  const name = Path.basename(base);
  write(dir, `${base}.js`, `"use strict";\n//# sourceMappingURL=${name}.js.map`);
  write(
    dir,
    `${base}.js.map`,
    JSON.stringify({ version: 3, file: `${name}.js`, sources: [`${name}.ts`] }),
  );
  write(dir, `${base}.d.ts`, 'export {};\n');
  recordOutputs(
    dir,
    ['.js', '.js.map', '.d.ts'].map(ext => Path.join(dir, base + ext)),
  );
}

const injected = 'plugins/default-browser-emulator/injected-scripts';
const exists = (dir, file) => Fs.existsSync(Path.join(dir, file));

test('removes the output of a deleted x.ts and keeps the output of one that is there', () => {
  const { dir, git } = repo(['pkg/lib/a.ts', 'pkg/lib/gone.ts']);
  compile(dir, 'pkg/lib/a');
  compile(dir, 'pkg/lib/gone');
  git('rm', '-q', 'pkg/lib/gone.ts');
  removeStaleOutput(dir);
  for (const ext of ['.js', '.js.map', '.d.ts']) {
    assert.equal(exists(dir, `pkg/lib/gone${ext}`), false, `gone${ext}`);
    assert.equal(exists(dir, `pkg/lib/a${ext}`), true, `a${ext}`);
  }
});

test('removes the output left in a folder whose sources were all deleted (#368)', () => {
  const { dir, git } = repo(['pkg/lib/a.ts', 'pkg/test/old.test.ts']);
  compile(dir, 'pkg/test/old.test');
  git('rm', '-q', 'pkg/test/old.test.ts');
  git('commit', '-q', '--no-verify', '--no-gpg-sign', '-m', 'delete the test folder');
  removeStaleOutput(dir);
  for (const ext of ['.js', '.js.map', '.d.ts']) {
    assert.equal(exists(dir, `pkg/test/old.test${ext}`), false, `old.test${ext}`);
  }
});

test('removes the output left in a deleted folder that also holds an untracked file (#368)', () => {
  const { dir, git } = repo(['pkg/lib/a.ts', 'pkg/mixed/m.ts']);
  compile(dir, 'pkg/mixed/m');
  git('rm', '-q', 'pkg/mixed/m.ts');
  git('commit', '-q', '--no-verify', '--no-gpg-sign', '-m', 'delete the folder');
  write(dir, 'pkg/mixed/notes.txt', 'notes\n');
  removeStaleOutput(dir);
  for (const ext of ['.js', '.js.map', '.d.ts'])
    assert.equal(exists(dir, `pkg/mixed/m${ext}`), false, `m${ext}`);
  assert.equal(exists(dir, 'pkg/mixed/notes.txt'), true);
});

test('never looks inside node_modules or build folders', () => {
  const { dir, git } = repo(['pkg/lib/a.ts', 'old/x.ts']);
  git('rm', '-q', 'old/x.ts');
  git('commit', '-q', '--no-verify', '--no-gpg-sign', '-m', 'delete the package');
  const outside = [
    'node_modules/dep/index',
    'old/node_modules/dep/index',
    'pkg/build/out',
    'old/build/out',
  ];
  for (const base of outside) compile(dir, base);
  removeStaleOutput(dir);
  for (const base of outside) {
    assert.equal(exists(dir, `${base}.js`), true, `${base}.js`);
  }
});

test('removes a deleted injected script, which is compiled without a source map (#369)', () => {
  const { dir, git } = repo([`${injected}/bar.ts`, `${injected}/foo.ts`, `${injected}/hand.js`]);
  for (const base of ['bar', 'foo']) {
    write(dir, `${injected}/${base}.js`, '"use strict";\n');
    write(dir, `${injected}/${base}.d.ts`, 'export {};\n');
  }
  recordOutputs(
    dir,
    ['foo.js', 'foo.d.ts'].map(name => Path.join(dir, injected, name)),
  );
  git('rm', '-q', `${injected}/foo.ts`);
  write(dir, `${injected}/new.js`, 'hand-written, not yet added\n');
  removeStaleOutput(dir);
  assert.equal(exists(dir, `${injected}/foo.js`), false);
  assert.equal(exists(dir, `${injected}/foo.d.ts`), false);
  for (const file of ['bar.ts', 'bar.js', 'bar.d.ts', 'hand.js', 'new.js']) {
    assert.equal(exists(dir, `${injected}/${file}`), true, file);
  }
});

test('keeps a hand-written x.js that replaced x.ts, and removes its stale map and .d.ts (#370)', () => {
  const { dir, git } = repo(['pkg/lib/a.ts', 'pkg/lib/rewritten.ts', 'pkg/lib/edited.ts']);
  compile(dir, 'pkg/lib/rewritten');
  compile(dir, 'pkg/lib/edited');
  git('rm', '-q', 'pkg/lib/rewritten.ts', 'pkg/lib/edited.ts');
  // rewritten from scratch, and edited in place (the comment stays, but the file is newer than its map)
  write(dir, 'pkg/lib/rewritten.js', 'module.exports = 1;\n');
  const later = new Date(Date.now() + 60e3);
  Fs.utimesSync(Path.join(dir, 'pkg/lib/edited.js'), later, later);
  removeStaleOutput(dir);
  for (const base of ['rewritten', 'edited']) {
    assert.equal(exists(dir, `pkg/lib/${base}.js`), true, `${base}.js`);
    assert.equal(exists(dir, `pkg/lib/${base}.js.map`), false, `${base}.js.map`);
    assert.equal(exists(dir, `pkg/lib/${base}.d.ts`), false, `${base}.d.ts`);
  }
});

test('keeps unrecorded or edited injected JavaScript even with a stale declaration', () => {
  const { dir, git } = repo([`${injected}/edited.ts`]);
  for (const base of ['edited', 'unknown']) {
    write(dir, `${injected}/${base}.js`, 'original');
    write(dir, `${injected}/${base}.d.ts`, 'export {};');
  }
  recordOutputs(
    dir,
    ['edited.js', 'edited.d.ts'].map(name => Path.join(dir, injected, name)),
  );
  git('rm', '-q', `${injected}/edited.ts`);
  write(dir, `${injected}/edited.js`, 'replacement');
  recordOutputs(dir, []);
  removeStaleOutput(dir);
  assert.equal(Fs.readFileSync(Path.join(dir, injected, 'edited.js'), 'utf8'), 'replacement');
  assert.ok(exists(dir, `${injected}/unknown.js`));
});

test('distribution includes every public workspace', () => {
  const { readWorkspaceGlobs } = require('../tools/repo-tools/workspaces');
  const root = Path.resolve(__dirname, '..');
  const { packages } = require('../package.dist.json').workspaces;
  for (const glob of readWorkspaceGlobs(root)) {
    if (packages.includes(glob)) continue;
    const paths = glob.endsWith('/*')
      ? Fs.readdirSync(Path.join(root, glob.slice(0, -2))).map(name => glob.slice(0, -1) + name)
      : [glob];
    for (const folder of paths) {
      const path = Path.join(root, folder, 'package.json');
      if (!Fs.existsSync(path)) continue;
      const pkg = JSON.parse(Fs.readFileSync(path, 'utf8'));
      assert.ok(pkg.private || packages.includes(folder), folder);
    }
  }
});

test('a same-second edit keeps both replacement sources and blocks packaging', () => {
  const { dir, git } = repo(['pkg/out.ts']);
  compile(dir, 'pkg/out');
  git('rm', '-q', 'pkg/out.ts');
  write(dir, 'pkg/out.js', 'module.exports=1;\n//# sourceMappingURL=out.js.map');
  write(dir, 'pkg/out.d.ts', 'export declare const x:number;');
  for (let i = 0; i < 2; i += 1) assert.throws(() => removeStaleOutput(dir, true), /ambiguous/);
  for (const ext of ['.js', '.d.ts']) assert.ok(exists(dir, 'pkg/out' + ext));
});

test('an archive without .git compiles and leaves unclassified files alone', t => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-archive-'));
  t.after(() => Fs.rmSync(dir, { recursive: true, force: true }));
  write(
    dir,
    'scripts/remove-stale-output.js',
    Fs.readFileSync(require.resolve('./remove-stale-output')),
  );
  Fs.mkdirSync(Path.join(dir, 'node_modules'));
  Fs.symlinkSync(
    Path.dirname(require.resolve('typescript/package.json')),
    Path.join(dir, 'node_modules/typescript'),
    'junction',
  );
  write(
    dir,
    'tsconfig.json',
    JSON.stringify({ compilerOptions: { target: 'ES2022', types: [] }, files: ['current.ts'] }),
  );
  write(dir, 'current.ts', 'export const current = 1;');
  compile(dir, 'old');
  execFileSync(process.execPath, ['scripts/remove-stale-output.js', '--compile'], {
    cwd: dir,
    stdio: 'pipe',
  });
  assert.ok(exists(dir, 'current.js'));
  assert.ok(exists(dir, 'old.js'));
});

test('watch cleans deleted tests across builds and preserves hand edits and failed emits', () => {
  const { dir } = repo(['first.test.ts', 'edited.ts', 'failed.ts']);
  const { watchReporter } = require('./remove-stale-output');
  const report = watchReporter(dir);
  function emit(base) {
    write(dir, base + '.js', '//# sourceMappingURL=' + base + '.js.map');
    write(dir, base + '.js.map', JSON.stringify({ sources: [base + '.ts'] }));
    for (const ext of ['.js', '.js.map']) report('TSFILE: ' + Path.join(dir, base + ext));
  }
  const ok = '12:55:22 AM - Found 0 errors. Watching for file changes.';
  emit('failed');
  report('12:55:20 AM - Found 1 error. Watching for file changes.');
  emit('first.test');
  emit('edited');
  report(ok);
  assert.ok(exists(dir, 'first.test.js'));
  Fs.unlinkSync(Path.join(dir, 'failed.ts'));
  Fs.unlinkSync(Path.join(dir, 'edited.ts'));
  write(dir, 'edited.js', 'edited\n//# sourceMappingURL=edited.js.map');
  Fs.renameSync(Path.join(dir, 'first.test.ts'), Path.join(dir, 'second.test.ts'));
  emit('second.test');
  report(ok);
  assert.ok(exists(dir, 'edited.js'));
  assert.ok(exists(dir, 'failed.js'));
  assert.ok(!exists(dir, 'first.test.js'));
  assert.ok(exists(dir, 'second.test.js'));
  Fs.unlinkSync(Path.join(dir, 'second.test.ts'));
  report(ok);
  assert.ok(!exists(dir, 'second.test.js'));
  assert.match(require('../package.json').scripts.watch, /remove-stale-output\.js --watch/);
});
