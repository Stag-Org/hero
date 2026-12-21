// eslint-disable-next-line import/no-extraneous-dependencies
const copyfiles = require('copyfiles');
void (async () => {
    await new Promise((resolve) => {
        copyfiles([
            'collect/certs/*',
            '.env*',
            // @stag-org/repo-tools 1.1.0 doesn't copy these two (1.2.0 does). Remove them here once
            // double-agent installs 1.2.0.
            'pnpm-workspace.yaml',
            'pnpm-lock.yaml',
            `${__dirname}/build`,
        ], 
        // copyfiles' API takes options here: "-e" and "-a" in the list were read as file names (#253)
        { all: true, exclude: '**/node_modules/**' }, () => {
            // eslint-disable-next-line no-console
            console.log('Extra DA Files Copied');
            resolve();
        });
    });
})();
//# sourceMappingURL=alsoCopy.js.map