// node --test .github/scripts/workflows.test.js
//
// Rules for the workflows in .github/workflows (issues #240-#243, #249, #254). It reads the YAML line by line, so it
// needs no packages: the Lint job runs it before anything is installed.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
const { test } = require('node:test');

const root = Path.resolve(__dirname, '..', '..');
const workflowsDir = Path.join(root, '.github', 'workflows');
const workflows = Fs.readdirSync(workflowsDir)
  .filter(name => name.endsWith('.yml') || name.endsWith('.yaml'))
  .map(name => ({
    name,
    lines: Fs.readFileSync(Path.join(workflowsDir, name), 'utf8').split('\n'),
  }));

function indentOf(line) {
  return line.length - line.trimStart().length;
}

// Each `run:` script with the line it starts on: a one-line value, or the block under `run: |`
function runScripts(lines) {
  const scripts = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^(\s*)(- )?run:\s*(.*)$/.exec(lines[i]);
    if (!match) continue;
    const keyIndent = match[1].length + (match[2] ? 2 : 0);
    const value = match[3];
    const script = [];
    if (/^[|>][-+]?\s*(#.*)?$/.test(value)) {
      for (let j = i + 1; j < lines.length; j += 1) {
        if (lines[j].trim() && indentOf(lines[j]) <= keyIndent) break;
        script.push(lines[j]);
      }
    } else {
      script.push(value);
    }
    scripts.push({ line: i + 1, script: script.join('\n') });
  }
  return scripts;
}

void test('workflows pass expressions to scripts through env, never inside run (#240, #249)', () => {
  const found = [];
  for (const { name, lines } of workflows) {
    for (const { line, script } of runScripts(lines)) {
      // an input, a branch name or a secret pasted into a script is read as shell code
      for (const [expression] of script.matchAll(/\$\{\{.*?\}\}/g)) {
        found.push(`${name}:${line}: ${expression}`);
      }
    }
  }
  assert.deepEqual(found, []);
});

void test('every workflow says which permissions its token has (#241)', () => {
  const missing = workflows
    .filter(({ lines }) => !lines.some(line => /^permissions:/.test(line)))
    .map(({ name }) => name);
  assert.deepEqual(missing, []);
});

void test('actions are pinned to a commit, and tools to a version (#242)', () => {
  const unpinned = [];
  for (const { name, lines } of workflows) {
    lines.forEach((line, i) => {
      const uses = /^\s*(?:- )?uses:\s*([^\s#]+)/.exec(line)?.[1];
      // a workflow of this repository runs at the commit that calls it
      if (uses && !uses.startsWith('./') && !/@[0-9a-f]{40}$/.test(uses)) {
        unpinned.push(`${name}:${i + 1}: ${uses}`);
      }
      if (/go (?:run|install) \S+@latest/.test(line))
        unpinned.push(`${name}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(unpinned, []);
});

void test("the MITM socket install workflow runs this commit's install.js (#243)", () => {
  const { lines } = workflows.find(x => x.name === 'mitm-socket-install.yml');
  const text = lines.join('\n');
  assert.match(text, /sparse-checkout: \|\n(\s+\S+\n)*\s+agent\/mitm-socket\/install\.js\n/);
  const scripts = runScripts(lines).map(x => x.script);
  assert.ok(
    scripts.some(
      script =>
        script.includes('cp "$GITHUB_WORKSPACE/agent/mitm-socket/install.js"') &&
        script.includes('node install.js'),
    ),
    'no step copies agent/mitm-socket/install.js into the installed package and runs it',
  );
});

void test('deploys remove what was removed from double-agent/, and keep what the server wrote (#254)', t => {
  const deployScript = Fs.readFileSync(Path.join(root, 'double-agent', 'deploy.sh'), 'utf8');
  const { lines } = workflows.find(x => x.name === 'double-agent-rsync.yml');
  for (const script of [deployScript, ...runScripts(lines).map(x => x.script)]) {
    for (const command of script.split('\n').filter(x => /^\s*rsync /.test(x))) {
      assert.match(command, / --delete /, command);
      assert.match(command, / --exclude-from '\.rsyncignore' /, command);
    }
  }

  if (spawnSync('rsync', ['--version']).status !== 0) {
    t.skip('rsync is not installed');
    return;
  }
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'rsync-delete-'));
  try {
    const source = Path.join(dir, 'source');
    const server = Path.join(dir, 'server');
    const write = (base, file, text = file) => {
      Fs.mkdirSync(Path.dirname(Path.join(base, file)), { recursive: true });
      Fs.writeFileSync(Path.join(base, file), text);
    };
    Fs.copyFileSync(
      Path.join(root, 'double-agent', '.rsyncignore'),
      Path.join((Fs.mkdirSync(source), source), '.rsyncignore'),
    );
    for (const file of ['package.json', 'collect/index.ts', 'collect/node_modules/.keep']) {
      write(source, file);
    }
    // what the server has: an earlier deploy's files and what only the server writes
    const serverOnly = [
      '.env',
      'build/.env',
      'collect/node_modules/x/index.js',
      'results/report.json',
      'profiles/chrome.json',
      'sessions/1.json',
      'cert.pem',
    ];
    for (const file of ['package.json', 'collect/index.ts', 'collect/removed.ts', ...serverOnly]) {
      write(server, file, 'server');
    }

    const result = spawnSync(
      'rsync',
      ['-a', '--delete', '--exclude-from', '.rsyncignore', './', server],
      { cwd: source, encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(Fs.existsSync(Path.join(server, 'collect/removed.ts')), false);
    assert.equal(
      Fs.readFileSync(Path.join(server, 'collect/index.ts'), 'utf8'),
      'collect/index.ts',
    );
    const kept = serverOnly.filter(file => Fs.existsSync(Path.join(server, file)));
    assert.deepEqual(kept, serverOnly);
    assert.equal(Fs.readFileSync(Path.join(server, '.env'), 'utf8'), 'server');
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
