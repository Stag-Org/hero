const Fs = require('fs');
const Path = require('path');
const { readWorkspaceGlobs } = require('../tools/repo-tools/workspaces');

// The research tools' tests (#59). They run where they are, like the product's, and share its per-test setup:
// the product packages they use are linked from the root, so they are the same modules.
const workspaces = [];
for (const packageGlob of readWorkspaceGlobs(__dirname)) {
  if (packageGlob.endsWith('/*')) {
    const workspacePath = packageGlob.replace('/*', '');
    for (const subdir of Fs.readdirSync(Path.resolve(__dirname, workspacePath))) {
      if (subdir === 'node_modules') continue;
      if (!Fs.statSync(Path.resolve(__dirname, workspacePath, subdir)).isDirectory()) continue;
      if (!Fs.existsSync(Path.resolve(__dirname, workspacePath, subdir, 'package.json'))) continue;
      workspaces.push(`${workspacePath}/${subdir}`);
    }
  } else {
    workspaces.push(packageGlob);
  }
}

module.exports = {
  verbose: false,
  testMatch: ['**/test/*.test.js'],
  testEnvironment: 'node',
  collectCoverage: false,
  transform: {},
  globalTeardown: '../jest.teardown.js',
  globalSetup: './jest.setup.js',
  setupFilesAfterEnv: ['../jest.setupPerTest.js'],
  testTimeout: 15e3,
  reporters: ['default', ['github-actions', { silent: false }], 'summary'],
  roots: workspaces.map(x => `${x}/`),
  // DoubleAgent's standalone server build holds copies of its packages
  modulePathIgnorePatterns: ['<rootDir>/double-agent/build/'],
};
