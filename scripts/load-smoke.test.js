const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { readPublishedPackages } = require('../tools/repo-tools/releaseVersionCheck');
const { dependencies } = require('../v26/package.json');

test('the Node smoke check links every published workspace at its release version', () => {
  const published = readPublishedPackages(path.resolve(__dirname, '..'));
  assert.ok(published.length);
  const missing = published.filter(
    ({ manifest }) => dependencies[manifest.name] !== manifest.version,
  );
  assert.deepEqual(
    missing.map(({ manifest }) => manifest.name),
    [],
  );
});
