import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import * as http from 'http';
import * as http2 from 'http2';
import * as net from 'net';
import * as tls from 'tls';
import RequestSession from '../handlers/RequestSession';
import { MitmProxy } from '../index';

let proxy: MitmProxy;
let session: RequestSession;

beforeAll(async () => {
  const certificateGenerator = MitmProxy.createCertificateGenerator();
  Helpers.onClose(() => certificateGenerator.close(), true);
  proxy = await MitmProxy.start(certificateGenerator);
  Helpers.onClose(() => proxy.close(), true);
  session = new RequestSession(
    'ip-hosts',
    {},
    TestLogger.forTest(module),
    undefined,
    undefined,
    true, // the test servers' certificates are self-signed
  );
  Helpers.onClose(() => session.close(), true);
  proxy.registerSession(session, false);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

// Like Chrome, which sends no server name (SNI) for an IP address
async function openTunnel(authority: string, protocol: string): Promise<tls.TLSSocket> {
  const connect = http.request({
    host: '127.0.0.1',
    port: proxy.port,
    method: 'CONNECT',
    path: authority,
    headers: {
      'proxy-authorization': `Basic ${Buffer.from(session.getProxyCredentials()).toString('base64')}`,
    },
  });
  connect.end();
  const socket = await new Promise<net.Socket>((resolve, reject) => {
    connect.once('connect', (_res, tunnel) => resolve(tunnel));
    connect.once('error', reject);
  });
  const secure = tls.connect({ socket, ALPNProtocols: [protocol], rejectUnauthorized: false });
  Helpers.onClose(() => void secure.destroy());
  await new Promise<void>((resolve, reject) => {
    secure.once('secureConnect', resolve);
    secure.once('error', reject);
    secure.once('close', () => reject(new Error('Tunnel closed before the TLS handshake')));
  });
  return secure;
}

async function getHttp1(socket: tls.TLSSocket, host: string): Promise<string> {
  const request = http.get({ path: '/', headers: { host }, createConnection: () => socket });
  const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
    request.once('response', resolve);
    request.once('error', reject);
  });
  return (await Helpers.readableToBuffer(response)).toString();
}

test.each([
  ['127.0.0.1', 'IP Address:127.0.0.1'],
  ['[::1]', 'IP Address:0:0:0:0:0:0:0:1'],
])('serves an https site at %s', async (host, subjectAltName) => {
  const server = await Helpers.runHttpsServer(
    (req, res) => void res.end(`host ${req.headers.host}`),
  );
  const authority = `${host}:${server.port}`;
  const socket = await openTunnel(authority, 'http/1.1');
  expect(socket.getPeerCertificate().subjectaltname).toBe(subjectAltName);
  expect(await getHttp1(socket, authority)).toBe(`host ${authority}`);
});

test.each(['127.0.0.1', '[::1]'])('serves an HTTP/2 site at %s', async host => {
  const server = await Helpers.runHttp2Server(
    (req, res) => void res.end(`authority ${req.authority}`),
  );
  const authority = `${host}:${server.port}`;
  const socket = await openTunnel(authority, 'h2');
  expect(socket.alpnProtocol).toBe('h2');
  const client = http2.connect(`https://${authority}`, { createConnection: () => socket });
  Helpers.onClose(() => void client.destroy());
  // Node's client leaves the brackets off an IPv6 :authority
  const stream = client.request({ ':path': '/', ':authority': authority });
  expect((await Helpers.readableToBuffer(stream)).toString()).toBe(`authority ${authority}`);
});

test('gives each IP address its own certificate when they connect together', async () => {
  const server = await Helpers.runHttpsServer((_req, res) => void res.end('ok'));
  const sockets = await Promise.all(
    ['127.0.0.1', '[::1]', '127.0.0.1', '[::1]'].map(x =>
      openTunnel(`${x}:${server.port}`, 'http/1.1'),
    ),
  );
  expect(sockets.map(x => x.getPeerCertificate().subjectaltname)).toEqual([
    'IP Address:127.0.0.1',
    'IP Address:0:0:0:0:0:0:0:1',
    'IP Address:127.0.0.1',
    'IP Address:0:0:0:0:0:0:0:1',
  ]);
});
