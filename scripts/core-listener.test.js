const assert = require('node:assert/strict');
const test = require('node:test');
const listener = require('../docker/listener');
test('the Core probe and server share port defaults and bind addresses', () => {
  assert.equal(listener({ HERO_CORE_PORT: ' ' }).url, 'ws://127.0.0.1:1818');
  assert.equal(listener({ HERO_CORE_HOST: '::' }).url, 'ws://[::1]:1818');
  assert.equal(
    listener({ HERO_CORE_HOST: '127.0.0.2', HERO_CORE_PORT: '8001' }).url,
    'ws://127.0.0.2:8001',
  );
  assert.throws(() => listener({ HERO_CORE_PORT: '0' }));
});
