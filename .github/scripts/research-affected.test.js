// node --test .github/scripts/*.test.js
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { researchAffected, linkedProductDirs } = require('./research-affected');

void test('the research job runs for research/, the emulator data and the root build setup (#59)', () => {
  assert.equal(researchAffected(['research/double-agent/collect/lib/Session.ts']), true);
  assert.equal(researchAffected(['emulator-data']), true);
  assert.equal(researchAffected(['pnpm-lock.yaml']), true);
  assert.equal(researchAffected(['tsconfig.json']), true);
});

void test('it runs for the source of a product package research/ links, or one those depend on (#59)', () => {
  const dirs = linkedProductDirs();
  // linked: client is @stag-org/hero; net comes in through core's dependencies
  assert.ok(dirs.includes('client') && dirs.includes('net'), dirs.join(' '));
  assert.equal(researchAffected(['core/lib/Session.ts']), true);
  assert.equal(researchAffected(['net/lib/TypeSerializer.ts']), true);
});

void test("it skips a change to product tests, docs, or packages research/ doesn't use (#59)", () => {
  assert.equal(researchAffected(['core/test/basic.test.ts', 'client/README.md']), false);
  assert.equal(researchAffected(['end-to-end/test/stealthLeaks.test.ts']), false);
  assert.equal(researchAffected(['docs/overview/arch.md', 'playground/index.ts']), false);
});
