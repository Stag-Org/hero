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

function invoke(t, op, env = {}) {
  const { run, log } = fixture(t, {
    openssl: 'exit 1',
    docker: `case "$1" in
 container) case "$4" in
 *State.Status*) echo "$state";;
 *State.Health*) echo healthy;;
 *State.StartedAt*) echo 2026-12-31T20:00:00Z;;
 *Config.Env*) echo "HERO_CORE_PORT=$port"; echo "HERO_CORE_AUTH_TOKEN=$value";;
 *HostPort*) [[ "$4" == *"$port/tcp"* ]] || exit 1; echo 3030;;
 esac;;
 logs) if [ "$3" != 2026-12-31T20:00:00Z ]; then echo '{"event":"stats","activeSessions":3}'; fi;;
 exec) cat >/dev/null;;
 esac`,
  });
  const result = run('hero-service.sh', [op], {
    state: 'running',
    port: '1818',
    value: 'test',
    ...env,
  });
  return { ...result, calls: log() };
}
test('status ignores the previous process', t => {
  const out = invoke(t, 'status');
  assert.equal(out.status, 0);
  assert.doesNotMatch(out.stdout, /3 open sessions/);
});
test('the container listener and published port may differ', t => {
  const out = invoke(t, 'status', { port: '2000' });
  assert.match(out.stdout, /localhost:3030/);
  assert.match(invoke(t, 'test', { port: '2000' }).calls, /HERO_CORE_HOST=127.0.0.1:2000/);
});
test('env round trips a quoted value', t => {
  const value = "fixture'quoted";
  const out = invoke(t, 'env', { value });
  const shell = spawnSync('bash', ['-c', out.stdout + '\nprintf %s "$HERO_CORE_AUTH_TOKEN"'], {
    encoding: 'utf8',
  });
  assert.equal(shell.stdout, value);
});
test('failed token generation prevents creation', t => {
  const out = invoke(t, 'start', { state: '' });
  assert.doesNotMatch(out.calls, /^run /m);
  assert.notEqual(out.status, 0);
});

void test('retains the Docker diagnostic when the CLI cannot check the daemon', t => {
  const { run } = fixture(t, { docker: 'echo "Docker context unavailable" >&2; exit 1' });
  const result = run('hero-service.sh', ['status']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Docker context unavailable/);
  assert.doesNotMatch(result.stderr, /isn't running/);
});
