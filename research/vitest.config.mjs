// The research tools' tests (#59). They run where they are, like the product's, and share its per-test setup:
// the product packages they use are linked from the root, so they are the same modules.
import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';

const require = createRequire(import.meta.url);
const { testDirectories } = require('../tools/repo-tools/testDirectories');

export default defineConfig({
  test: {
    globals: true,
    include: testDirectories(import.meta.dirname).map(dir => `${dir}/**/test/*.test.js`),
    // DoubleAgent's standalone server build holds copies of its packages
    exclude: ['**/node_modules/**', 'double-agent/build/**'],
    fileParallelism: false,
    testTimeout: 15e3,
    hookTimeout: 60e3,
    teardownTimeout: 60e3,
    globalSetup: ['./vitest.globalSetup.js'],
    setupFiles: ['../vitest.setupPerTest.js'],
    reporters: process.env.GITHUB_ACTIONS ? ['default', 'github-actions'] : ['default'],
  },
});
