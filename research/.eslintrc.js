// The research tools lint with the product's rules, against their own TypeScript project (#59)
const { monorepo } = require('../tools/repo-tools/eslint');

module.exports = monorepo(__dirname);

// tsconfig.json compiles TypeScript in place and leaves JavaScript sources out, so typed rules on them read this one
module.exports.overrides.push(
  {
    files: ['*.js'],
    parserOptions: { project: './tsconfig.eslint.json' },
  },
  {
    files: ['browser-profiler/**/*', 'double-agent-stacks/**/*'],
    rules: {
      'no-console': 'off',
    },
  },
);
