const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { EventEmitter } = require('node:events');
const { runInNewContext } = require('node:vm');
for (const stage of ['core', 'listen'])
  test('stop during ' + stage + ' initialization', async () => {
    const events = [];
    let release;
    const wait = new Promise(r => {
      release = r;
    });
    const proc = Object.assign(new EventEmitter(), {
      env: { HERO_CORE_AUTH_TOKEN: 'a'.repeat(40) },
      exit: code => events.push('exit ' + code),
    });
    const core = {
      start: async () => {
        if (stage === 'core') await wait;
        return {};
      },
      shutdown: async () => {
        events.push('shutdown');
      },
    };
    class Server {
      async listen() {
        events.push('listen');
        await wait;
        return 'fixture';
      }
      async close() {
        events.push('close');
      }
    }
    const mod = {};
    const load = id =>
      id === './listener' ? require('./listener') : { default: core, CoreServer: Server };
    load.main = mod;
    runInNewContext(readFileSync(require.resolve('./server'), 'utf8'), {
      module: mod,
      require: load,
      process: proc,
      console: { log: s => events.push(JSON.parse(s).event) },
      setInterval: () => ({ unref() {} }),
      clearInterval() {},
    });
    await new Promise(r => setImmediate(r));
    proc.emit('SIGTERM');
    release();
    await new Promise(r => setImmediate(r));
    assert.ok(!events.includes('started'), events.join(','));
    assert.deepEqual(
      events.filter(x => ['listen', 'close', 'shutdown', 'exit 0'].includes(x)),
      stage === 'core' ? ['shutdown', 'exit 0'] : ['listen', 'close', 'shutdown', 'exit 0'],
    );
  });
