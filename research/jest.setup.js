const fs = require('fs');

// As the root's jest.setup.js, for this workspace's .data-test (#59)
const CertificateManager = require('../agent/mitm-socket/lib/CertificateGenerator').default;

module.exports = async () => {
  try {
    fs.rmSync(`${__dirname}/.data-test`, { recursive: true, force: true });
    fs.mkdirSync(`${__dirname}/.data-test`);
    const certManager = new CertificateManager({ storageDir: `${__dirname}/.data-test` });
    await certManager.waitForConnected;
    certManager.close();
  } catch (err) {
    // ignore
  }
};
