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
  const deployScript = Fs.readFileSync(
    Path.join(root, 'research', 'double-agent', 'deploy.sh'),
    'utf8',
  );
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
      Path.join(root, 'research', 'double-agent', '.rsyncignore'),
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

// The secrets a workflow reads, but GITHUB_TOKEN, which every workflow has
function secretsRead(lines) {
  const names = new Set();
  for (const line of lines) {
    if (line.trimStart().startsWith('#')) continue;
    for (const [, name] of line.matchAll(/secrets\.([A-Za-z_][A-Za-z0-9_]*)/g)) {
      if (name !== 'GITHUB_TOKEN') names.add(name);
    }
  }
  return names;
}

// The keys of the block under the line at `index`: the lines below it that are indented deeper, at the first
// such indent
function childKeys(lines, index) {
  const keys = [];
  let childIndent;
  for (let i = index + 1; i < lines.length; i += 1) {
    if (!lines[i].trim() || lines[i].trimStart().startsWith('#')) continue;
    const indent = indentOf(lines[i]);
    if (indent <= indentOf(lines[index])) break;
    childIndent ??= indent;
    const match = /^\s*([A-Za-z_][A-Za-z0-9_-]*):/.exec(lines[i]);
    if (indent === childIndent && match) keys.push({ key: match[1], index: i });
  }
  return keys;
}

void test('a workflow that calls another passes it each secret it reads', () => {
  // a called workflow sees only the secrets its caller passes, so one it isn't given reads as empty
  const problems = [];
  for (const { name, lines } of workflows) {
    for (let i = 0; i < lines.length; i += 1) {
      const match = /^(\s*)uses:\s*\.\/\.github\/workflows\/([^\s#]+)/.exec(lines[i]);
      if (!match) continue;
      const called = workflows.find(x => x.name === match[2]);
      if (!called) {
        problems.push(`${name}:${i + 1}: ${match[2]} isn't in .github/workflows`);
        continue;
      }
      let job = i;
      while (job > 0 && (!lines[job].trim() || indentOf(lines[job]) >= match[1].length)) job -= 1;
      const secretsKey = childKeys(lines, job).find(x => x.key === 'secrets');
      if (secretsKey && /^\s*secrets:\s*inherit\s*(#.*)?$/.test(lines[secretsKey.index])) continue;
      const passed = secretsKey ? childKeys(lines, secretsKey.index).map(x => x.key) : [];

      const callIndex = called.lines.findIndex(line => /^\s*workflow_call:\s*(#.*)?$/.test(line));
      const callSecrets =
        callIndex === -1
          ? undefined
          : childKeys(called.lines, callIndex).find(x => x.key === 'secrets');
      const declared = callSecrets
        ? childKeys(called.lines, callSecrets.index).map(x => x.key)
        : [];

      for (const secret of secretsRead(called.lines)) {
        if (!passed.includes(secret))
          problems.push(`${name}:${i + 1}: doesn't pass ${secret} to ${match[2]}`);
      }
      for (const secret of passed) {
        if (!declared.includes(secret))
          problems.push(`${name}:${i + 1}: ${match[2]} doesn't declare ${secret}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

void test("the DoubleAgent server's addresses come from secrets, so the public logs mask them", () => {
  // GitHub prints variables in logs as they are, and masks only secrets (and only those the job names)
  const addresses = [
    'DA_SERVER',
    'DA_MAIN_DOMAIN',
    'DA_CROSS_DOMAIN',
    'DA_COLLECT_CONTROLLER_HOST',
  ];
  const problems = [];
  for (const { name, lines } of workflows) {
    lines.forEach((line, index) => {
      if (line.trimStart().startsWith('#')) return;
      for (const variable of addresses) {
        if (line.includes(`vars.${variable}`))
          problems.push(`${name}:${index + 1}: reads vars.${variable}`);
      }
    });
    // a workflow that reaches the server by name also sees the bare host names and what they resolve to, so it
    // names those too (GitHub masks only the secrets a job names)
    const read = secretsRead(lines);
    const byName = ['DA_COLLECT_CONTROLLER_HOST', 'DA_MAIN_DOMAIN', 'DA_CROSS_DOMAIN'].filter(s =>
      read.has(s),
    );
    if (byName.length) {
      for (const needed of ['DA_MAIN_DOMAIN', 'DA_CROSS_DOMAIN', 'DA_SERVER']) {
        if (!read.has(needed)) problems.push(`${name}: names ${byName[0]} but not ${needed}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

// The step's `working-directory:` for the `run:` key at `index`, or '' when the step has none
function stepWorkingDirectory(lines, index) {
  const keyIndent = indentOf(lines[index]) + (/^\s*- /.test(lines[index]) ? 2 : 0);
  let start = index;
  while (start > 0 && !/^\s*- /.test(lines[start])) start -= 1;
  for (let i = start; i < lines.length; i += 1) {
    if (i > start && lines[i].trim() && indentOf(lines[i]) < keyIndent) break;
    if (i > start && /^\s*- /.test(lines[i]) && indentOf(lines[i]) + 2 === keyIndent) break;
    const match = /^\s*(?:- )?working-directory:\s*(\S+)/.exec(lines[i]);
    if (match) return match[1];
  }
  return '';
}

// A repository file in the tree as it is: a .js or .d.ts TypeScript compiles in place exists as its .ts (#59)
function inRepo(path) {
  if (Fs.existsSync(path)) return true;
  const ts = path
    .replace(/\.d\.ts$|\.js$/, '.ts')
    .replace(/\.cjs$/, '.cts')
    .replace(/\.mjs$/, '.mts');
  return ts !== path && Fs.existsSync(ts);
}

// The lines of the block value under the key at `index`, which is indented `keyIndent`
function childLines(lines, index, keyIndent) {
  const block = [];
  for (let i = index + 1; i < lines.length; i += 1) {
    if (lines[i].trim() && indentOf(lines[i]) <= keyIndent) break;
    block.push(lines[i]);
  }
  return block;
}

void test('every path a workflow checks out sparsely, and every repository script it runs, exists (#363)', () => {
  // cone-mode sparse checkout doesn't check that a path exists, so a moved folder fails only when its script runs
  const missing = [];
  for (const { name, lines } of workflows) {
    lines.forEach((line, i) => {
      const match = /^(\s*)sparse-checkout:\s*(.*)$/.exec(line);
      if (!match) return;
      // another repository's checkout: its paths aren't in this one
      let withStart = i;
      while (withStart > 0 && !/^\s*with:/.test(lines[withStart])) withStart -= 1;
      if (childKeys(lines, withStart).some(x => x.key === 'repository')) return;
      const paths = /^[|>][-+]?\s*$/.test(match[2])
        ? childLines(lines, i, match[1].length)
        : [match[2]];
      for (const path of paths.map(x => x.replace(/#.*/, '').trim()).filter(Boolean)) {
        if (!Fs.existsSync(Path.join(root, path))) missing.push(`${name}:${i + 1}: ${path}`);
      }
    });

    for (const { line, script } of runScripts(lines)) {
      const workingDirectory = stepWorkingDirectory(lines, line - 1);
      if (workingDirectory.includes('${{')) continue;
      const base = Path.join(root, workingDirectory);
      // a step that runs in a checkout of its own (eg path: hero) isn't checked here
      if (!Fs.existsSync(base)) continue;
      const topLevel = new Set(Fs.readdirSync(base));
      for (const [, command, path] of script.matchAll(
        /(^\s*|(?:&&|\|\||;|\||\b(?:node|bash|sh|tsx))\s+)?(?<![\w./$@{-])(?:\.\/)?([\w.@-]+(?:\/[\w.@-]+)+\.(?:sh|js|cjs|mjs|ts|py))(?![\w/-])/gm,
      )) {
        // a script it runs, or a path into one of the repository's folders
        if (command === undefined && !topLevel.has(path.split('/')[0])) continue;
        if (!inRepo(Path.join(base, path))) missing.push(`${name}:${line}: ${path}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

void test("no Vitest filter starts with '/', which Git Bash on Windows turns into a Windows path (#364)", () => {
  const found = [];
  for (const { name, lines } of workflows) {
    for (const { line, script } of runScripts(lines)) {
      for (const command of script.replace(/\\\n/g, ' ').split('\n')) {
        const args = /\bvitest run\b(.*)/.exec(command)?.[1];
        if (!args) continue;
        for (const arg of args.split(/\s+/)) {
          if (/^['"]?\//.test(arg)) found.push(`${name}:${line}: ${arg}`);
        }
      }
    }
  }
  assert.deepEqual(found, []);
});

void test('the built Javascript branch has the compiled files, which the source tree ignores (#362)', t => {
  const { lines } = workflows.find(x => x.name === 'js-branch.yml');
  const publish = lines.findIndex(line => /^\s*- name: Publish branch\s*$/.test(line));
  const { script } = runScripts(lines).find(x => x.line > publish + 1);
  const all = script.split('\n');
  // what it runs in build-dist before it commits, but setting the runner's global git identity
  const staging = all
    .slice(
      all.findIndex(x => x.trim() === 'cd build-dist') + 1,
      all.findIndex(x => /^\s*git commit /.test(x)),
    )
    .filter(x => !/git config --global/.test(x))
    .join('\n');
  if (spawnSync('git', ['--version']).status !== 0) {
    t.skip('git is not installed');
    return;
  }

  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'built-js-'));
  try {
    const write = (file, text = file) => {
      Fs.mkdirSync(Path.dirname(Path.join(dir, file)), { recursive: true });
      Fs.writeFileSync(Path.join(dir, file), text);
    };
    // build-dist gets the source tree's ignore files (tools/repo-tools/copyWorkspaceFiles.js)
    for (const file of ['.gitignore', 'examples/.gitignore']) {
      write(file, Fs.readFileSync(Path.join(root, file), 'utf8'));
    }
    const built = [
      'core/index.js',
      'core/index.d.ts',
      'core/index.js.map',
      'core/index.cjs',
      'client/index.js',
      'plugins/default-browser-emulator/index.js',
      'plugins/default-browser-emulator/data/config.json',
      'agent/mitm-socket/install.js',
      'agent/mitm-socket/dist/connect',
      'examples/plugins-HelloHero.js',
    ];
    for (const file of [...built, 'node_modules/x/index.js', 'core/.env']) write(file);
    const stage = () =>
      spawnSync('bash', ['-e', '-c', staging], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
      });

    let result = stage();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const staged = spawnSync('git', ['ls-files'], { cwd: dir, encoding: 'utf8' }).stdout.split(
      '\n',
    );
    assert.deepEqual(
      built.filter(file => !staged.includes(file)),
      [],
    );
    assert.deepEqual(
      staged.filter(file => file.startsWith('node_modules/') || file.endsWith('.env')),
      [],
    );

    // a build without its entry points doesn't get pushed
    Fs.rmSync(Path.join(dir, '.git'), { recursive: true, force: true });
    Fs.rmSync(Path.join(dir, 'core/index.js'));
    result = stage();
    assert.notEqual(result.status, 0, 'staged a build without core/index.js');
    assert.match(result.stdout + result.stderr, /core\/index\.js/);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

void test('publication covers documentation pushes and manual tests have a separate group', () => {
  const publish = workflows.find(w => w.name === 'js-branch.yml').lines;
  assert.ok(publish.includes('  push:'));
  assert.ok(!publish.some(line => line.trim().startsWith('paths-ignore:')));
  const matrix = workflows.find(w => w.name === 'lint-and-test.yml').lines;
  assert.match(
    matrix.find(line => line.trim().startsWith('group:')),
    /\$\{\{ github\.event_name \}\}/,
  );
});
