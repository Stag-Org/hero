// node --test tools/repo-tools/test/agentTestingLoads.test.js (after pnpm install and pnpm run tsc)
//
// pnpm's bin shims (vitest's included) export a NODE_PATH that holds node_modules/.pnpm/node_modules, so under
// them a package can require what it does not declare. Node run any other way (an IDE's Vitest, a script) has no
// such path, and an undeclared require fails there. The undeclared-imports check sees string specifiers only.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const Path = require('node:path');
const { test } = require('node:test');

const root = Path.resolve(__dirname, '../../..');

void test('agent/testing loads without the NODE_PATH of pnpm bin shims', () => {
  const env = { ...process.env };
  delete env.NODE_PATH;
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      // index.js reads Vitest's `test` global at load
      "globalThis.test = Object.assign(() => {}, { skip() {} }); require('@stag-org/unblocked-agent-testing'); process.exit(0)",
    ],
    { cwd: Path.join(root, 'agent/main'), env, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr);
});
