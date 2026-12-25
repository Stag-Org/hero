// As the root's vitest.globalSetup.js, for this workspace's .data-test (#59)
const Fs = require('fs');
const CertificateManager = require('../agent/mitm-socket/lib/CertificateGenerator').default;

// Vitest reads a CommonJS file as its default export
module.exports = async () => {
  const dataDir = `${__dirname}/.data-test`;
  try {
    Fs.rmSync(dataDir, { recursive: true, force: true });
    Fs.mkdirSync(dataDir);
    const certManager = new CertificateManager({ storageDir: dataDir });
    await certManager.waitForConnected;
    certManager.close();
  } catch {
    // the tests make what they need
  }
};
