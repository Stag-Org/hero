import downloadFile from '@stag-org/commons/lib/downloadFile';
import { Helpers } from '@stag-org/unblocked-agent-testing';
import { spawn } from 'child_process';
import { createHash } from 'crypto';
import * as Fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as net from 'net';
import * as Os from 'os';
import * as Path from 'path';
import { gzipSync } from 'zlib';

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

const certsDir = Path.join(__dirname, '../../testing/certs');
// self-signed: nothing trusts it
const untrustedCert = {
  key: Fs.readFileSync(`${certsDir}/key.pem`),
  cert: Fs.readFileSync(`${certsDir}/cert.pem`),
};
// a CA certificate for localhost, trusted by a process started with NODE_EXTRA_CA_CERTS=<it>
const trustedCertPath = `${certsDir}/multi-host-cert.pem`;
const trustedCert = {
  key: Fs.readFileSync(`${certsDir}/multi-host-key.pem`),
  cert: Fs.readFileSync(trustedCertPath),
};

const version = '1.2.3';
const filename = `connect_${version}_linux_x86_64.gz`;
const binary = Buffer.from('#!/bin/sh\necho connect\n');
const gzippedBinary = gzipSync(binary);

function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

const proxyEnvNames = [
  'https_proxy',
  'http_proxy',
  'all_proxy',
  'no_proxy',
  'npm_config_https_proxy',
  'npm_config_http_proxy',
  'npm_config_proxy',
  'npm_config_no_proxy',
].flatMap(x => [x, x.toUpperCase()]);

test('downloadFile refuses an untrusted certificate through a proxy', async () => {
  const release = await startReleaseServer(untrustedCert);
  const proxy = await startProxy();
  const destination = Path.join(makeTempDir(), filename);

  const savedEnv = Object.fromEntries(proxyEnvNames.map(x => [x, process.env[x]]));
  for (const name of proxyEnvNames) delete process.env[name];
  process.env.HTTPS_PROXY = proxy.url;
  try {
    await expect(downloadFile(`${release.url}/${filename}`, destination)).rejects.toMatchObject({
      code: 'DEPTH_ZERO_SELF_SIGNED_CERT',
    });
  } finally {
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
  expect(proxy.connects).toEqual([release.host]);
  expect(release.requests).toEqual([]);
  expect(Fs.existsSync(destination)).toBe(false);
});

describe('install.js', () => {
  test('installs a download that matches the checksum in the package', async () => {
    const release = await startReleaseServer();
    const result = await runInstall({
      packagedChecksums: `${sha256('other')}  connect_${version}_mac_arm64.gz\n${sha256(gzippedBinary)}  ${filename}\n`,
      env: { ULX_MITM_SOCKET_RELEASES_URL: release.url },
    });
    expect(result.code).toBe(0);
    expect(result.binary).toEqual(binary);
    // the checksum comes from the package, not from the release
    expect(release.requests).toEqual([`/release/${filename}`]);
  });

  test('refuses a download that does not match the checksum in the package', async () => {
    const release = await startReleaseServer();
    const result = await runInstall({
      packagedChecksums: `${sha256('another binary')}  ${filename}\n`,
      env: { ULX_MITM_SOCKET_RELEASES_URL: release.url },
    });
    expect(result.code).toBe(1);
    expect(result.output).toContain('Checksum mismatch');
    expect(result.binary).toBeNull();
  });

  test('does not download without a checksum for this platform in the package', async () => {
    const release = await startReleaseServer();
    const result = await runInstall({
      packagedChecksums: `${sha256(gzippedBinary)}  connect_${version}_mac_arm64.gz\n`,
      env: { ULX_MITM_SOCKET_RELEASES_URL: release.url },
    });
    expect(result.code).toBe(1);
    expect(result.output).toContain(`connect.checksum has no checksum for ${filename}`);
    expect(result.binary).toBeNull();
    expect(release.requests).toEqual([]);
  });

  test('does not download from the default release without checksums in the package', async () => {
    // the default release is on github.com: the proxy records the attempt and refuses it
    const proxy = await startProxy();
    const result = await runInstall({ env: { HTTPS_PROXY: proxy.url } });
    expect(result.code).toBe(1);
    expect(result.output).toContain('This package has no connect.checksum');
    expect(result.binary).toBeNull();
    expect(proxy.connects).toEqual([]);
  });

  test('uses the connect.checksum of ULX_MITM_SOCKET_RELEASES_URL for a package without checksums', async () => {
    const release = await startReleaseServer();
    const result = await runInstall({ env: { ULX_MITM_SOCKET_RELEASES_URL: release.url } });
    expect(result.code).toBe(0);
    expect(result.binary).toEqual(binary);
    expect(release.requests).toEqual(['/release/connect.checksum', `/release/${filename}`]);
  });

  test('verifies the release certificate through a proxy', async () => {
    const release = await startReleaseServer(trustedCert);
    const proxy = await startProxy();
    const packagedChecksums = `${sha256(gzippedBinary)}  ${filename}\n`;
    const env = { ULX_MITM_SOCKET_RELEASES_URL: release.url, HTTPS_PROXY: proxy.url };

    const untrusted = await runInstall({ packagedChecksums, env });
    expect(untrusted.code).toBe(1);
    expect(untrusted.binary).toBeNull();
    expect(release.requests).toEqual([]);
    expect(proxy.connects).toEqual([release.host]);

    const trusted = await runInstall({
      packagedChecksums,
      env: { ...env, NODE_EXTRA_CA_CERTS: trustedCertPath },
    });
    expect(trusted.code).toBe(0);
    expect(trusted.binary).toEqual(binary);
    expect(release.requests).toEqual([`/release/${filename}`]);
    expect(proxy.connects).toEqual([release.host, release.host]);
  });
});

function makeTempDir(): string {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'mitm-socket-install-'));
  Helpers.onClose(() => Fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Runs install.js in a package of its own, on a host without Go, for linux x64.
 */
test('does not accept a longer version with the same prefix', async () => {
  const result = await runInstall({
    env: {},
    setup: dir => {
      const target = Path.join(dir, 'dist/linux-x64');
      Fs.mkdirSync(target, { recursive: true });
      Fs.writeFileSync(Path.join(target, 'version'), version + '0');
      Fs.writeFileSync(Path.join(target, 'connect'), binary);
    },
  });
  expect(result.code).toBe(1);
  expect(result.output).not.toContain('already installed');
});
test('uses the bundled amd64 artifact for Node x64 without Go', async () => {
  const result = await runInstall({
    env: {},
    setup: dir => {
      Fs.mkdirSync(Path.join(dir, 'dist'));
      const path = Path.join(dir, 'bundled');
      Fs.writeFileSync(path, binary);
      Fs.writeFileSync(
        Path.join(dir, 'dist/artifacts.json'),
        JSON.stringify([{ goos: 'linux', goarch: 'amd64', name: 'connect', path }]),
      );
    },
  });
  expect(result.code).toBe(0);
  expect(result.binary).toEqual(binary);
});
async function runInstall(options: {
  setup?: (dir: string) => void;
  packagedChecksums?: string;
  env: Record<string, string>;
}): Promise<{ code: number | null; output: string; binary: Buffer | null }> {
  const dir = makeTempDir();
  Fs.copyFileSync(Path.join(__dirname, '../install.js'), `${dir}/install.js`);
  Fs.writeFileSync(`${dir}/package.json`, JSON.stringify({ version }));
  Fs.mkdirSync(`${dir}/go`);
  Fs.writeFileSync(`${dir}/go/go.mod`, 'module connect\n\ngo 1.27\n');
  Fs.mkdirSync(`${dir}/bin`);
  if (options.packagedChecksums) {
    Fs.writeFileSync(`${dir}/connect.checksum`, options.packagedChecksums);
  }

  options.setup?.(dir);
  const child = spawn(process.execPath, [`${dir}/install.js`], {
    env: {
      // an empty PATH: no go
      PATH: `${dir}/bin`,
      NODE_PATH: Path.join(__dirname, '../node_modules'),
      npm_config_os: 'linux',
      npm_config_cpu: 'x64',
      ...options.env,
    },
    timeout: 30e3,
  });
  let output = '';
  child.stdout.on('data', x => (output += x));
  child.stderr.on('data', x => (output += x));
  const code = await new Promise<number | null>(resolve => child.once('close', resolve));

  const binaryPath = `${dir}/dist/linux-x64/connect`;
  return {
    code,
    output,
    binary: Fs.existsSync(binaryPath) ? Fs.readFileSync(binaryPath) : null,
  };
}

/**
 * A release on 127.0.0.1 that serves the binary, and a connect.checksum that matches it.
 */
async function startReleaseServer(
  tlsOptions?: https.ServerOptions,
): Promise<{ url: string; host: string; requests: string[] }> {
  const requests: string[] = [];
  const handler: http.RequestListener = (req, res) => {
    requests.push(req.url!);
    if (req.url === `/release/${filename}`) res.end(gzippedBinary);
    else if (req.url === '/release/connect.checksum') {
      res.end(`${sha256(gzippedBinary)}  ${filename}\n`);
    } else res.writeHead(404).end();
  };
  const server = tlsOptions ? https.createServer(tlsOptions, handler) : http.createServer(handler);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  Helpers.onClose(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const port = (server.address() as net.AddressInfo).port;
  // a TLS client doesn't send an IP address as the server name: use localhost for https
  const host = tlsOptions ? `localhost:${port}` : `127.0.0.1:${port}`;
  return { url: `${tlsOptions ? 'https' : 'http'}://${host}/release`, host, requests };
}

/**
 * An HTTP proxy that records each CONNECT, and tunnels only the ones to this machine (127.0.0.1).
 */
async function startProxy(): Promise<{ url: string; connects: string[] }> {
  const connects: string[] = [];
  const sockets = new Set<net.Socket>();
  const server = http.createServer((req, res) => res.writeHead(405).end());
  server.on('connect', (req: http.IncomingMessage, socket: net.Socket, head: Buffer) => {
    connects.push(req.url!);
    sockets.add(socket);
    const [host, port] = req.url!.split(':');
    if (host !== '127.0.0.1' && host !== 'localhost') {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    const upstream = net.connect(Number(port), '127.0.0.1', () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    sockets.add(upstream);
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  Helpers.onClose(() => {
    for (const socket of sockets) socket.destroy();
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  return { url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`, connects };
}

test.skipIf(process.platform === 'win32')(
  'source build sets Go target independently of host defaults',
  async () => {
    const result = await runInstall({
      env: { GOOS: 'windows', GOARCH: 'arm64' },
      setup: dir => {
        Fs.writeFileSync(
          Path.join(dir, 'bin/go'),
          `#!/bin/sh
if [ "$1" = version ]; then
  echo 'go version go1.27.1-X:experiment linux/amd64'
else
  echo "$GOOS/$GOARCH" > connect
fi
`,
          { mode: 0o755 },
        );
      },
    });
    expect(result.code).toBe(0);
    expect(result.binary?.toString().trim()).toBe('linux/amd64');
  },
);
