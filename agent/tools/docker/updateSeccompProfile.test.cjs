const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('only a validated refresh replaces the profile used by run-agent', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-seccomp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = 'updateSeccompProfile.js';
  const target = 'seccomp_profile.json';
  for (const file of [script, target])
    fs.copyFileSync(path.join(__dirname, file), path.join(dir, file));
  const read = () => fs.readFileSync(path.join(dir, target), 'utf8');
  const before = read();
  const refresh = content => {
    fs.writeFileSync(path.join(dir, 'input.json'), content);
    execFileSync(process.execPath, [script, 'input.json'], { cwd: dir, stdio: 'pipe' });
  };
  for (const invalid of ['{', '{}', before.replace('SCMP_ACT_ERRNO', 'SCMP_ACT_ALLOW')]) {
    assert.throws(() => refresh(invalid));
    assert.equal(read(), before);
  }
  const profile = JSON.parse(before);
  profile.syscalls = profile.syscalls.filter(
    rule => rule.comment !== 'Allow create user namespaces',
  );
  profile.syscalls.at(-1).comment = 'updated';
  refresh(JSON.stringify(profile));
  const after = read();
  assert.equal(JSON.parse(after).syscalls.at(-1).comment, 'updated');
  assert.ok(
    JSON.parse(after).syscalls.some(rule => rule.comment === 'Allow create user namespaces'),
  );
  refresh(after);
  assert.equal(read(), after);
  assert.equal(fs.existsSync(path.join(dir, 'docker_seccomp_profile.json')), false);
});
