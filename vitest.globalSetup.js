// A fresh storage root for each Vitest invocation. BrowserProcess owns its children.
const Fs = require('fs');
const Os = require('os');
const Path = require('path');

module.exports = async () => {
  const dataDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-test-'));
  const original = {};
  for (const key of ['ULX_DATA_DIR', 'ULX_NETWORK_DIR', 'HERO_TEST_ROOT']) {
    original[key] = process.env[key];
    process.env[key] = dataDir;
  }
  let manager;
  let timeout;
  try {
    const CertificateManager = require('./agent/mitm-socket/lib/CertificateGenerator').default;
    manager = new CertificateManager({ storageDir: dataDir });
    // IPC connects before the certificate authority finishes writing its files.
    await Promise.race([
      manager.getCertificate('localhost'),
      new Promise(resolve => {
        timeout = setTimeout(resolve, 15_000);
      }),
    ]);
  } catch {
    // Tests can create their own certificates on demand.
  } finally {
    clearTimeout(timeout);
    await manager?.close();
  }
  return () => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    Fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
  };
};
