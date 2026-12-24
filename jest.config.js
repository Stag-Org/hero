const Fs = require('fs');
const Path = require('path');
const { readWorkspaceGlobs } = require('./tools/repo-tools/workspaces');

// Tests run where they are: TypeScript compiles in place, so each test's .js sits beside its .ts (#59)
const workspaces = [];
for (const packageGlob of readWorkspaceGlobs(__dirname)) {
  if (packageGlob.startsWith('../')) continue;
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
  collectCoverageFrom: workspaces.map(x => `${x}/**/*.js`),
  coverageReporters: ['text-summary', 'json'],
  coveragePathIgnorePatterns: [
    'node_modules',
    '<rootDir>/testing/*',
    '<rootDir>/.*/interfaces/*',
    '<rootDir>/.*/interfaces/*.[ts|js]',
    '<rootDir>/.*/bin/*.[ts|js]',
    '<rootDir>/.*/start.[ts|js]',
    '<rootDir>/.*/install.[ts|js]',
    '<rootDir>/.*/install/*.[ts|js]',
    '<rootDir>/.*/server.[ts|js]',
    '<rootDir>/.*/test/.*.js',
    '<rootDir>/.*.d.ts',
    '<rootDir>/.*.json',
  ],
  globalTeardown: './jest.teardown.js',
  globalSetup: './jest.setup.js',
  setupFilesAfterEnv: ['./jest.setupPerTest.js'],
  testTimeout: 15e3,
  reporters: ['default', ['github-actions', { silent: false }], 'summary'],
  roots: workspaces.map(x => `${x}/`),
  // the published tree and DoubleAgent's standalone build hold copies of the packages
  modulePathIgnorePatterns: [
    '<rootDir>/build-dist/',
    '<rootDir>/build/',
    '<rootDir>/research/double-agent/build/',
  ],
};
