const assert = require('node:assert/strict');
const { test } = require('node:test');
const Fs = require('node:fs');
const Os = require('node:os');
const Path = require('node:path');
test('docs refuses source overlap and preserves edits and unrelated files', async () => {
  const { build } = await import('../tools/docs-server/docs-server.mjs');
  const temp = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-docs-test-'));
  try {
    assert.throws(() => build(Path.resolve(__dirname, '..')), /overlapping/);
    assert.throws(() => build(Path.resolve(__dirname, '../docs')), /overlapping/);
    assert.throws(() => build(Path.resolve(__dirname, '../docs/generated')), /overlapping/);
    const out = Path.join(temp, 'out');
    build(out);
    build(out);
    const file = Path.join(out, 'index.html');
    Fs.writeFileSync(file, 'edited');
    assert.throws(() => build(out), /edited/);
    assert.equal(Fs.readFileSync(file, 'utf8'), 'edited');
  } finally {
    Fs.rmSync(temp, { recursive: true, force: true });
  }
});
