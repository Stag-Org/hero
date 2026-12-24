// The product's tests. They run where they are: TypeScript compiles in place, so each test's .js sits beside its
// .ts (#59). Vitest loads only the test files; what they require, Node loads, so a test and the product share
// each module.
import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';

const require = createRequire(import.meta.url);
const { testDirectories } = require('./tools/repo-tools/testDirectories');

export default defineConfig({
  test: {
    globals: true,
    include: testDirectories(import.meta.dirname).map(dir => `${dir}/**/test/*.test.js`),
    exclude: ['**/node_modules/**'],
    // the tests share local ports, Chrome and .data-test: one file at a time
    fileParallelism: false,
    testTimeout: 15e3,
    hookTimeout: 60e3,
    teardownTimeout: 60e3,
    globalSetup: ['./vitest.globalSetup.js'],
    setupFiles: ['./vitest.setupPerTest.js'],
    reporters: process.env.GITHUB_ACTIONS ? ['default', 'github-actions'] : ['default'],
  },
});
