import { AssignmentType } from '@double-agent/collect-controller/interfaces/IAssignment';
import Config from '@double-agent/config';
import IncomingMessage from '@double-agent/tls-server/lib/IncomingMessage';
import ServerResponse from '@double-agent/tls-server/lib/ServerResponse';
import { readFileSync } from 'fs';
import * as http from 'http';
import * as http2 from 'http2';
import * as https from 'https';
import { AddressInfo } from 'net';
import * as net from 'net';
import * as Path from 'path';
import createTlsRequestHandler from '../lib/createTlsRequestHandler';
import SessionTracker from '../lib/SessionTracker';
import BaseServer from '../servers/BaseServer';
import Http2Server from '../servers/Http2Server';
import HttpServer from '../servers/HttpServer';

const { MainDomain, TlsDomain } = Config.collect.domains;
const certsDir = Path.resolve(__dirname, '../../../../testing/certs');
// the servers read their certificates from Certs: use the test ones
// eslint-disable-next-line @typescript-eslint/no-var-requires
require('../servers/Certs').default = () => ({
  key: readFileSync(`${certsDir}/key.pem`),
  cert: readFileSync(`${certsDir}/cert.pem`),
});

let tracker: SessionTracker;
let sessionId: string;
let httpServer: HttpServer;
let http2Server: Http2Server;
let context: any;

beforeAll(async () => {
  tracker = new SessionTracker();
  // sessions without plugins: no servers to start
  (tracker as any).pluginDelegate = { plugins: [] };
  sessionId = (await tracker.createSession(AssignmentType.Individual, 'mac-os-14--chrome-120-0'))
    .id;
  context = { sessionTracker: tracker, plugin: { id: 'test' } };
  httpServer = await new HttpServer(0, {}).start(context);
  http2Server = await new Http2Server(0, {}).start(context);
});

afterAll(async () => {
  await httpServer?.stop();
  await http2Server?.stop();
  await tracker?.shutdown();
});

test('answers a session id that has a line break', async () => {
  const res = await request(httpServer, '/page?sessionId=%0Anope', { host: MainDomain });
  expect(res.status).toBe(404);
});

test('answers a Host header that makes no URL', async () => {
  const res = await request(httpServer, '/page', { host: 'not a host' });
  expect(res.status).toBe(400);
});

test('answers a WebSocket upgrade without a session', async () => {
  const answer = await rawRequest(
    httpServer,
    [
      'GET /ws HTTP/1.1',
      `Host: ${MainDomain}`,
      'Connection: Upgrade',
      'Upgrade: websocket',
      'Sec-WebSocket-Version: 13',
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
      '',
      '',
    ].join('\r\n'),
  );
  expect(answer).toMatch(/^HTTP\/1.1 404 /);
});

test('answers requests that expect 100-continue on the HTTP/2 port', async () => {
  // HTTP/1.1 over TLS (allowHTTP1)
  const http1 = await new Promise<number>((resolve, reject) => {
    const req = https.request({
      host: '127.0.0.1',
      port: portOf(http2Server),
      method: 'POST',
      path: `/page?sessionId=${sessionId}`,
      headers: { host: MainDomain, expect: '100-continue', 'content-type': 'text/plain' },
      rejectUnauthorized: false,
      timeout: 5e3,
    });
    req.on('continue', () => req.end('body'));
    req.on('response', res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('timeout', () => req.destroy(new Error('No answer')));
    req.on('error', reject);
  });
  expect(http1).toBe(404);

  // HTTP/2
  const client = http2.connect(`https://127.0.0.1:${portOf(http2Server)}`, {
    rejectUnauthorized: false,
  });
  try {
    const status = await new Promise<number>((resolve, reject) => {
      const stream = client.request(
        {
          ':method': 'POST',
          ':path': `/page?sessionId=${sessionId}`,
          ':authority': MainDomain,
          expect: '100-continue',
        },
        { endStream: false },
      );
      stream.on('continue', () => stream.end('body'));
      stream.on('response', headers => resolve(headers[':status'] as number));
      // read the answer's body: a stream with unread data never closes, and client.close() waits for it
      stream.resume();
      stream.on('error', reject);
      stream.setTimeout(5e3, () => reject(new Error('No answer')));
    });
    expect(status).toBe(404);
  } finally {
    client.close();
  }
});

test('closes an HTTP/2 request for a host it does not serve, and keeps serving', async () => {
  const client = http2.connect(`https://127.0.0.1:${portOf(http2Server)}`, {
    rejectUnauthorized: false,
  });
  try {
    const closeCode = await new Promise<number>((resolve, reject) => {
      const stream = client.request({ ':path': '/page', ':authority': 'unknown.example' });
      stream.on('response', () => reject(new Error('Answered')));
      stream.on('error', () => null);
      stream.on('close', () => resolve(stream.rstCode));
      stream.setTimeout(5e3, () => reject(new Error('No answer')));
      stream.end();
    });
    expect(closeCode).toBe(http2.constants.NGHTTP2_REFUSED_STREAM);
  } finally {
    client.close();
  }
  const res = await request(httpServer, `/page?sessionId=${sessionId}`, { host: MainDomain });
  expect(res.status).toBe(404);
});

test('answers TLS requests for an unknown host or session', async () => {
  const server = await new BaseServer('tls', 0, {}).start(context);
  const handler = createTlsRequestHandler(server, context);
  const answers: any[] = [];
  const child: any = { send: message => answers.push(message.response) };
  const socket = { remoteAddress: '127.0.0.1', remotePort: 50000 };
  const send = (connectionId: string, url: string, host: string): Promise<void> =>
    handler(
      new IncomingMessage({
        connectionId,
        url,
        method: 'GET',
        headers: { host },
        rawHeaders: [],
        socket,
        connection: socket,
      } as any),
      new ServerResponse(child, { connectionId }),
    );

  await expect(send('1', '/page', 'unknown.example')).resolves.toBeUndefined();
  await expect(send('2', '/page?sessionId=nope', TlsDomain)).resolves.toBeUndefined();
  await expect(send('3', '/page?sessionId=constructor', TlsDomain)).resolves.toBeUndefined();
  expect(answers.map(x => [x.connectionId, x.status])).toEqual([
    ['1', 421],
    ['2', 404],
    ['3', 404],
  ]);
});

function portOf(server: BaseServer): number {
  const internal = (server as any).httpServer ?? (server as any).http2Server;
  return (internal.address() as AddressInfo).port;
}

function request(
  server: BaseServer,
  path: string,
  headers: http.OutgoingHttpHeaders,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: portOf(server), path, headers, timeout: 5e3 },
      res => {
        let body = '';
        res.on('data', chunk => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      },
    );
    req.on('timeout', () => req.destroy(new Error('No answer')));
    req.on('error', reject);
    req.end();
  });
}

function rawRequest(server: BaseServer, data: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(portOf(server), '127.0.0.1', () => socket.write(data));
    let answer = '';
    socket.setTimeout(5e3, () => socket.destroy(new Error('No answer')));
    socket.on('data', chunk => {
      answer += chunk;
      if (answer.includes('\r\n\r\n')) {
        socket.destroy();
        resolve(answer);
      }
    });
    socket.on('error', reject);
    socket.on('close', () => resolve(answer));
  });
}
