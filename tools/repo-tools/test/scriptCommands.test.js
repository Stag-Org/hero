// node --test tools/repo-tools/test/scriptCommands.test.js (after pnpm install)
//
// The isolated install links into a package's node_modules/.bin only the bins of what that package (or, through
// the root's .bin, the root) declares. A hoisted install also linked the bins of everything else, so scripts could
// run a command nothing declared, and a removed devDependency left scripts that fail with "not found" (#59).
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const Fs = require('node:fs');
const Path = require('node:path');
const { test } = require('node:test');
const { readWorkspaceGlobs } = require('../workspaces');

const root = Path.resolve(__dirname, '../../..');

// shell builtins and commands of the system or the toolchain, not of a dependency
const systemCommands = new Set([
  'bash',
  'cat',
  'cd',
  'cp',
  'echo',
  'env',
  'exit',
  'export',
  'git',
  'mkdir',
  'mv',
  'node',
  'npm',
  'pnpm',
  'rm',
  'sh',
  'sudo',
  'test',
  'true',
  'xargs',
]);

/** The command word of each command in a package.json script. */
function scriptCommands(script) {
  const plain = script
    .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '""')
    .replace(/\$\([^)]*\)/g, '""')
    .replace(/`[^`]*`/g, '""');
  const commands = [];
  for (const part of plain.split(/&&|\|\||[;|&]/)) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    // leading VAR=value assignments, and cross-env's, set the environment of the command that follows
    while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words.shift();
    if (words[0] === 'cross-env') {
      commands.push('cross-env');
      words.shift();
      while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words.shift();
    }
    if (words.length) commands.push(words[0]);
  }
  return commands;
}

function workspaceDirs() {
  const dirs = [root];
  for (const glob of readWorkspaceGlobs(root)) {
    if (glob.endsWith('/*')) {
      const parent = Path.join(root, glob.slice(0, -2));
      for (const entry of Fs.readdirSync(parent, { withFileTypes: true })) {
        if (entry.isDirectory()) dirs.push(Path.join(parent, entry.name));
      }
    } else {
      dirs.push(Path.join(root, glob));
    }
  }
  return dirs.filter(dir => Fs.existsSync(Path.join(dir, 'package.json')));
}

void test('scriptCommands: chains, pipes, substitutions, quotes and environment assignments', () => {
  assert.deepEqual(scriptCommands('node ./a run && prettier data/**/*.json --write'), [
    'node',
    'prettier',
  ]);
  assert.deepEqual(
    scriptCommands(`export $(cat .env | xargs) && node -e 'require("./x").default(); y()'`),
    ['export', 'node'],
  );
  assert.deepEqual(scriptCommands('cross-env A=1 B=2 vitest run; X=1 tsc -b | tee'), [
    'cross-env',
    'vitest',
    'tsc',
    'tee',
  ]);
});

void test('every workspace package.json script runs only commands the install provides', () => {
  assert.ok(Fs.existsSync(Path.join(root, 'node_modules/.bin')), 'run pnpm install first');
  const missing = [];
  for (const dir of workspaceDirs()) {
    const { scripts = {} } = JSON.parse(Fs.readFileSync(Path.join(dir, 'package.json'), 'utf8'));
    const binDirs = [Path.join(dir, 'node_modules/.bin'), Path.join(root, 'node_modules/.bin')];
    for (const [name, script] of Object.entries(scripts)) {
      for (const command of scriptCommands(script)) {
        if (systemCommands.has(command) || command.includes('/')) continue;
        if (binDirs.some(binDir => Fs.existsSync(Path.join(binDir, command)))) continue;
        missing.push(`${Path.relative(root, dir) || '.'} "${name}": ${command}`);
      }
    }
  }
  assert.deepEqual(missing, [], 'scripts run commands that no declared dependency provides');
});

void test('pnpm exec lerna works at the root, as version:bump needs (versionBump.js)', () => {
  const result = spawnSync('pnpm', ['exec', 'lerna', '--version'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});
