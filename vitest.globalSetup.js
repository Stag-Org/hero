// Run once before and after a test run (globalSetup in vitest.config.mjs): a fresh .data-test with the
// certificates the tests' servers use, and no Chrome left running on Windows afterwards.
const Fs = require('fs');
const Os = require('os');
const { execSync } = require('child_process');
// a file of the build tree, not a dependency: the root package declares none of the workspaces (#59)
const CertificateManager = require('./agent/mitm-socket/lib/CertificateGenerator').default;

async function setup() {
  const dataDir = `${__dirname}/.data-test`;
  try {
    Fs.rmSync(dataDir, { recursive: true, force: true });
    Fs.rmSync(`${__dirname}/.ulixee`, { recursive: true, force: true });
    Fs.mkdirSync(dataDir);
    const certManager = new CertificateManager({ storageDir: dataDir });
    await certManager.waitForConnected;
    certManager.close();
  } catch {
    // the tests make what they need
  }
}

function teardown() {
  try {
    if (Os.platform() === 'win32') execSync('taskkill /t /f /im chrome.exe 2> nul');
  } catch {
    // none running
  }
}

// Vitest reads a CommonJS file as its default export: a setup that returns its teardown
module.exports = async () => {
  await setup();
  return teardown;
};
