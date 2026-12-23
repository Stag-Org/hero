const fs = require('fs');
const rmSync = 'rmSync' in fs ? 'rmSync' : 'rmdirSync';
// a file of the build tree, not a dependency: the root package declares none of the workspaces (#59)
const CertificateManager = require('./agent/mitm-socket/lib/CertificateGenerator').default;
module.exports = async () => {
    try {
        fs[rmSync](`${__dirname}/.data-test`, { recursive: true });
        fs[rmSync](`${__dirname}/.ulixee`, { recursive: true });
        fs.mkdirSync(`${__dirname}/.data-test`);
        // generate certs
        const certManager = new CertificateManager({
            storageDir: `${__dirname}/.data-test`,
        });
        await certManager.waitForConnected;
        certManager.close();
    }
    catch (err) {
        // ignore
    }
};
//# sourceMappingURL=jest.setup.js.map