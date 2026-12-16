const { monorepo } = require('./tools/repo-tools/eslint');
module.exports = monorepo(__dirname);
module.exports.ignorePatterns.push('DomExtractor.js');
// #59 step 3: the product depends on the research half (DoubleAgent, the profiler, the emulator
// builder) only through data: the emulator-data folder (plugins/default-browser-emulator/paths.json)
// and the real-user-agents data and library. Keep code imports from creeping in. See ARCH.md.
const researchImports = {
    patterns: [
        {
            group: [
                '@double-agent/*',
                '@ulixee/double-agent-stacks',
                '@ulixee/unblocked-browser-profiler*',
                '@ulixee/unblocked-browser-emulator-builder',
                '**/double-agent/**',
                '**/double-agent-stacks/**',
                '**/browser-profiler/**',
                '**/browser-emulator-builder/**',
                '@stag-org/real-user-agents/scripts/**',
                '@stag-org/real-user-agents/data-generators/**',
                '**/real-user-agents/scripts/**',
                '**/real-user-agents/data-generators/**',
            ],
            message: 'Product code must not import the research tools; use their published data instead (ARCH.md, "The product and the research tools").',
        },
    ],
};
module.exports.overrides.push({
    files: ['browser-profiler/**/*', 'double-agent-stacks/**/*'],
    rules: {
        'no-console': 'off',
    },
}, {
    files: [
        'agent/**/*.ts',
        'client/**/*.ts',
        'commons/**/*.ts',
        'core/**/*.ts',
        'interfaces/**/*.ts',
        'js-path/**/*.ts',
        'mcp/**/*.ts',
        'net/**/*.ts',
        'playground/**/*.ts',
        'plugin-utils/**/*.ts',
        'plugins/**/*.ts',
        'specification/**/*.ts',
        'timetravel/**/*.ts',
        'real-user-agents/index.ts',
        'real-user-agents/lib/**/*.ts',
        'real-user-agents/data/**/*.ts',
        'real-user-agents/interfaces/**/*.ts',
    ],
    rules: {
        'no-restricted-imports': ['error', researchImports],
    },
}, {
    files: ['**/*.test.ts'],
    rules: {
        'jest/no-standalone-expect': [
            'error',
            { additionalTestBlockFunctions: ['testIfNotOnGithubWindows', 'testIfNotOnGithubMac'] },
        ],
    },
});
//# sourceMappingURL=.eslintrc.js.map