// Smoke test for an installed @stag-org/unblocked-agent-mitm-socket (run by mitm-socket-install.yml).
// Run it from the folder that holds node_modules. It makes a real Chrome-emulated TLS connection with the
// downloaded connect binary and sends one HTTP/2 request over it.
const { createRequire } = require('module');
const fs = require('fs');
const http2 = require('http2');
const os = require('os');
const path = require('path');

const requireInstalled = createRequire(path.join(process.cwd(), 'package.json'));
const packageName = '@stag-org/unblocked-agent-mitm-socket';
const packageDir = path.dirname(requireInstalled.resolve(`${packageName}/package.json`));
const MitmSocket = requireInstalled(packageName).default;
const MitmSocketSession = requireInstalled(`${packageName}/lib/MitmSocketSession`).default;
// commons is a dependency of mitm-socket, not of this folder: pnpm only links direct dependencies here
const requireFromPackage = createRequire(path.join(packageDir, 'package.json'));
const { log } = requireFromPackage('@stag-org/commons/lib/Logger').default(module);

const host = process.env.SMOKE_HOST || 'github.com';
const clientHelloId = process.env.SMOKE_CLIENT_HELLO_ID || 'chrome-158';

(async function main() {
  const binDir = path.join(packageDir, 'dist', `${os.platform()}-${os.arch()}`);
  const binary = path.join(binDir, os.platform() === 'win32' ? 'connect.exe' : 'connect');
  if (!fs.existsSync(binary)) throw new Error(`connect binary not installed at ${binary}`);
  const version = fs.readFileSync(path.join(binDir, 'version'), 'utf8');
  console.log(
    'Installed %s (version file %s, %d bytes)',
    binary,
    version,
    fs.statSync(binary).size,
  );

  const session = new MitmSocketSession(log, { clientHelloId, rejectUnauthorized: true });
  const socket = new MitmSocket('smoke', log, {
    host,
    port: '443',
    servername: host,
    isSsl: true,
  });
  try {
    await socket.connect(session, 30e3);
    console.log('TLS connected to %s as %s, ALPN=%s', host, clientHelloId, socket.alpn);
    if (socket.alpn !== 'h2') throw new Error(`expected ALPN h2, got ${socket.alpn}`);

    const client = http2.connect(`https://${host}`, { createConnection: () => socket.socket });
    let status;
    let timer;
    try {
      status = await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out waiting for HTTP/2 headers')), 30e3);
        client.once('error', reject);
        const request = client.request({ ':path': '/' });
        request.once('response', headers => resolve(headers[':status']));
        request.once('error', reject);
        request.once('close', () => reject(new Error('Stream closed before HTTP/2 headers')));
        request.resume();
        request.end();
      });
    } finally {
      clearTimeout(timer);
      client.destroy();
    }
    console.log('HTTP/2 GET https://%s/ -> %s', host, status);
    if (!(status >= 200 && status < 400)) throw new Error(`unexpected status ${status}`);
  } finally {
    socket.close();
    session.close();
  }
  console.log('OK: the downloaded connect binary works');
  process.exit(0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
