const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { test } = require('node:test');

function fixture(t, prefix = 'hero-tools-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function write(file, value) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
  }
  return { dir, write, read: file => fs.readFileSync(path.join(dir, file), 'utf8') };
}
test('repeating the data copy replaces the old tree without nesting it', t => {
  const { dir, write, read } = fixture(t);
  const parent = 'build-dist/plugins/default-browser-emulator';
  const data = parent + '/data';
  write(parent + '/index.js', 'keep me');
  write('emulator-data/sub/current.json', 'v1');
  write('emulator-data/obsolete.json', 'old');
  const source = path.join(__dirname, 'copy-dist-data.js');
  if (fs.existsSync(source)) write('scripts/copy-dist-data.js', fs.readFileSync(source, 'utf8'));
  const command = require('../package.json').scripts['copy:dist'].split(' && ')[1];
  const run = () =>
    spawnSync(command, {
      cwd: dir,
      shell: true,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: path.resolve(__dirname, '../node_modules/.bin') + path.delimiter + process.env.PATH,
      },
    });
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  assert.equal(read(data + '/sub/current.json'), 'v1');
  write('emulator-data/sub/current.json', 'v2');
  fs.unlinkSync(path.join(dir, 'emulator-data/obsolete.json'));
  const second = run();
  assert.equal(second.status, 0, second.stderr);
  assert.equal(read(data + '/sub/current.json'), 'v2');
  assert.deepEqual(fs.readdirSync(path.join(dir, data)), ['sub']);
  assert.equal(read(parent + '/index.js'), 'keep me');
  fs.renameSync(path.join(dir, 'emulator-data'), path.join(dir, 'unavailable'));
  assert.notEqual(run().status, 0);
  assert.equal(read(data + '/sub/current.json'), 'v2');
});
