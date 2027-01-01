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
  try {
    const CertificateManager = require('./agent/mitm-socket/lib/CertificateGenerator').default;
    manager = new CertificateManager({ storageDir: dataDir });
    await manager.waitForConnected;
  } catch {
    // Tests can create their own certificates on demand.
  } finally {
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
