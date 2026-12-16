// eslint-disable-next-line import/no-extraneous-dependencies
const copyfiles = require('copyfiles');
void (async () => {
    await new Promise((resolve) => {
        copyfiles([
            '-e "node_modules"',
            'collect/certs/*',
            '.env*',
            // @stag-org/repo-tools 1.1.0 doesn't copy these two (1.2.0 does). Remove them here once
            // double-agent installs 1.2.0.
            'pnpm-workspace.yaml',
            'pnpm-lock.yaml',
            '-a',
            `${__dirname}/build`,
        ], {}, () => {
            // eslint-disable-next-line no-console
            console.log('Extra DA Files Copied');
            resolve();
        });
    });
})();
//# sourceMappingURL=alsoCopy.js.map