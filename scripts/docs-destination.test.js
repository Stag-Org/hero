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

void test('docs indexes full text, resolves raw links and checks generated targets', async () => {
  const { DocsSite } = await import('../tools/docs-server/docs-server.mjs');
  const site = new DocsSite();
  const file = 'advanced-client/tab.md';
  const page = site.render(
    file,
    [
      '# [API](tab.md) <span>/</span> Tab',
      '### tab.search _(query)_ <i>W3C</i>',
      '<a href="tab.md?q=1#search">valid</a>',
      '',
      '[bad fragment](tab.md##search)',
      '<a href="../advanced-client/">no index</a>',
      '',
      'a'.repeat(21000) + ' search tail',
    ].join('\n'),
  );
  site.pages = new Map([[file, page]]);
  assert.equal(page.title, 'API / Tab');
  assert.ok(page.ids.has('search'));
  assert.match(page.html, /tab\.html\?q=1#search/);
  assert.match(site.searchIndex()[0].b, /search tail$/);
  const problems = site.check();
  assert.equal(problems.length, 2);
  assert.ok(problems.some(x => x.includes('##search')));
  assert.ok(problems.some(x => x.includes('advanced-client/,')));
});
