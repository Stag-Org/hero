const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
function fixture(t, commands) {
  const cwd = mkdtempSync(join(tmpdir(), 'hero-fixture-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const calls = join(cwd, 'calls');
  writeFileSync(calls, '');
  for (const [name, script] of Object.entries(commands))
    writeFileSync(
      join(cwd, name),
      '#!/usr/bin/env bash\nset -eu\necho "$*" >> "$calls"\n' + script,
      { mode: 0o755 },
    );
  const run = (script, args = [], env = {}) =>
    spawnSync('bash', [join(__dirname, script), ...args], {
      cwd,
      encoding: 'utf8',
      env: { PATH: cwd + ':' + process.env.PATH, calls, ...env },
    });
  return { run, cwd, log: () => readFileSync(calls, 'utf8') };
}

for (const [scenario, code, marker, success] of [
  ['wait for a clean exit', 0, 'page-read', true],
  ['reject failed close after page read', 1, 'page-read', false],
  ['require page read', 0, 'missing', false],
]) {
  test(scenario, t => {
    const { run, cwd, log } = fixture(t, {
      openssl: 'echo fixture',
      sleep: ':',
      docker: `case "$1" in
      inspect) case "$3" in
        *State.Running*) if [ -e polled ]; then echo false; else touch polled; echo true; fi;;
        *State.ExitCode*) echo "$code";;
      esac;;
      logs) echo "$marker";;
    esac`,
    });
    // Exercise the non-holding client phase in isolation.
    const script = readFileSync(join(__dirname, 'check-service.sh'), 'utf8');
    const phase = script.slice(
      script.indexOf('start_client "$name-server" 0'),
      script.indexOf('docker stop --time'),
    );
    const file = join(cwd, 'client.sh');
    writeFileSync(file, script.slice(0, script.indexOf('docker network create')) + phase);
    const result = run(require('node:path').relative(__dirname, file), ['test-image'], {
      code: String(code),
      marker,
    });
    assert.equal(result.status, success ? 0 : 1, result.stderr);
    if (success) {
      assert.equal(log().match(/State.Running/g)?.length, 2);
      assert.match(log(), /State.ExitCode/);
    }
  });
}
function install(t, version) {
  const { run, log, cwd } = fixture(t, {
    pnpm: `case "$1" in
    view) case "$3" in
      version) echo "$version";;
      dependencies) echo '{"@stag-org/chrome-120-0":"1.0.0"}';;
    esac;;
    --version) echo 11.0.0;;
    add) :;;
 esac`,
  });
  return { result: run('install-hero.sh', [], { version }), log: log(), cwd };
}
test('resolve latest once for the build allowlist and installation', t => {
  const { result, log, cwd } = install(t, '2.3.4-beta.1');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(log.trim().split('\n'), [
    'view @stag-org/hero@latest version',
    'view @stag-org/unblocked-agent@2.3.4-beta.1 dependencies --json',
    '--version',
    'add @stag-org/hero@2.3.4-beta.1 @stag-org/hero-core@2.3.4-beta.1 @stag-org/net@2.3.4-beta.1',
  ]);
  assert.match(
    readFileSync(join(cwd, 'pnpm-workspace.yaml'), 'utf8'),
    /'@stag-org\/chrome-120-0': true/,
  );
});
test('reject an ambiguous version before installing', t => {
  const { result, log } = install(t, '1.0.0\n1.1.0');
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(log, /^add /m);
});
