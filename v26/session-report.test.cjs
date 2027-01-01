const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const Database = require('better-sqlite3');

test('report both Core event types and page console messages', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-log-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new Database(path.join(dir, 'session.db'));
  try {
    db.exec(`create table Session(renderingEngineVersion text);
  insert into Session values ('test');
  create table SessionLogs(level text,action text,data text);
  create table PageLogs(type text,message text);
  insert into PageLogs values ('log','ignored'),('error','broken'),('warning','slow'),
   ('events.page-error','exception'),('events.error','crashed');`);
  } finally {
    db.close();
  }
  const out = execFileSync(process.execPath, [path.join(__dirname, 'log-errors.cjs'), dir], {
    encoding: 'utf8',
  });
  for (const line of [
    'error: broken',
    'warning: slow',
    'events.page-error: exception',
    'events.error: crashed',
  ])
    assert.ok(out.includes('page ' + line), out);
  assert.doesNotMatch(out, /ignored/);
});
