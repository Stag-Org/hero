// eslint-disable-next-line import/no-extraneous-dependencies
const copyfiles = require('copyfiles');
void (async () => {
    await new Promise(resolve => {
        copyfiles([
            'browser-profiler/main/chrome-docker/*',
            'browser-profiler/main/chrome-docker/.dockerignore',
            'browser-profiler/.env*',
            'double-agent/collect/certs/*',
            'double-agent/**/.env*',
            'agent/testing/certs/*.pem',
            'agent/mitm-socket/dist/**',
            `${__dirname}/build`,
        ], 
        // copyfiles' API takes options here: "-e" and "-a" in the list were read as file names (#253)
        { all: true, exclude: '**/node_modules/**' }, () => {
            // eslint-disable-next-line no-console
            console.log('Extra Files Copied');
            resolve();
        });
    });
})();
//# sourceMappingURL=alsoCopy.js.map