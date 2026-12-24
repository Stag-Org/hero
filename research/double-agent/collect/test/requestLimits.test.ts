import { AssignmentType } from '@double-agent/collect-controller/interfaces/IAssignment';
import Config from '@double-agent/config';
import { EventEmitter } from 'events';
import { readFileSync } from 'fs';
import * as http from 'http';
import * as http2 from 'http2';
import { AddressInfo } from 'net';
import WebSocket = require('ws');
import * as Path from 'path';
import SessionTracker from '../lib/SessionTracker';
import Http2FrameTap from '../servers/Http2FrameTap';
import Http2Server from '../servers/Http2Server';
import HttpServer from '../servers/HttpServer';

const { MainDomain } = Config.collect.domains;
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

beforeAll(async () => {
  tracker = new SessionTracker();
  // sessions without plugins: no servers to start
  (tracker as any).pluginDelegate = { plugins: [] };
  sessionId = (await tracker.createSession(AssignmentType.Individual, 'mac-os-14--chrome-120-0'))
    .id;
  const context: any = { sessionTracker: tracker, plugin: { id: 'test' } };
  const routes: any = {
    '/echo': {
      protocol: 'http',
      path: '/echo',
      handlerFn: ctx => ctx.res.end(JSON.stringify(ctx.requestDetails.bodyJson)),
    },
  };
  httpServer = await new HttpServer(0, routes).start(context);
  http2Server = await new Http2Server(0, {}).start(context);
});

afterAll(async () => {
  await httpServer?.stop();
  await http2Server?.stop();
  await tracker?.shutdown();
});

test('removes closed HTTP/2 connections once no open session needs them', async () => {
  for (let i = 0; i < 10; i += 1) {
    await http2Request('/page');
  }
  // one for an open session
  await http2Request(`/page?sessionId=${sessionId}`);
  await waitFor(() => http2Server.sessions.every(x => x.isClosed));
  expect(http2Server.sessions).toHaveLength(1);
  expect([...http2Server.sessions[0].sessionIds]).toEqual([sessionId]);

  // once the session is gone, the next connection that closes takes it along
  const otherSessionId = (await tracker.createSession(AssignmentType.Individual, 'x')).id;
  await tracker.deleteSession(sessionId);
  sessionId = otherSessionId;
  await http2Request('/page');
  await waitFor(() => http2Server.sessions.length === 0);
});

test('records a bounded number of events for one HTTP/2 connection', async () => {
  const client = http2.connect(`https://127.0.0.1:${portOf(http2Server)}`, {
    rejectUnauthorized: false,
  });
  try {
    await new Promise(resolve => client.once('remoteSettings', resolve));
    for (let i = 0; i < 1500; i += 1) {
      await new Promise(resolve => client.ping(Buffer.alloc(8, i % 256), resolve));
    }
    const connection = http2Server.sessions.find(x =>
      x.id.endsWith(`:${(client.socket as any).localPort}`),
    );
    expect(connection.activity.filter(x => x.type === 'ping').length).toBeGreaterThan(0);
    expect(connection.activity.length).toBeLessThanOrEqual(1000);
  } finally {
    client.close();
  }
});

test('keeps a bounded number of HTTP/2 frames it reads', () => {
  const socket: any = Object.assign(new EventEmitter(), {
    pause() {},
    resume() {},
    destroy() {},
  });
  const tap = new Http2FrameTap(socket);
  const frames: Buffer[] = [Buffer.from('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n')];
  for (let streamId = 1; streamId < 4000; streamId += 2) {
    frames.push(frame(2, 0, streamId, Buffer.from([0, 0, 0, 0, 15])));
    frames.push(frame(1, 0x4, streamId, Buffer.from([0x82])));
  }
  socket.emit('data', Buffer.concat(frames));
  expect(tap.priorityFrames.length).toBeLessThanOrEqual(64);
  expect((tap as any).headersByStreamId.size).toBeLessThanOrEqual(256);
  tap.destroy();
});

test('answers a request body over the limit with 413', async () => {
  const status = await new Promise<number>((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: portOf(httpServer),
      method: 'POST',
      path: `/test/echo?sessionId=${sessionId}`,
      headers: { host: MainDomain, 'content-type': 'application/json' },
      timeout: 30e3,
    });
    req.on('response', res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('timeout', () => req.destroy(new Error('No answer')));
    req.on('error', reject);
    const chunk = Buffer.alloc(1024 * 1024, 'a');
    const write = (count: number): void => {
      if (count === 0 || req.destroyed) return void req.end();
      if (req.write(chunk)) write(count - 1);
      else req.once('drain', () => write(count - 1));
    };
    write(70);
  });
  expect(status).toBe(413);
});

test('reads a character split between two chunks of a body', async () => {
  const body = Buffer.from(JSON.stringify({ text: 'ü€😀' }));
  const res = await new Promise<string>((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: portOf(httpServer),
      method: 'POST',
      path: `/test/echo?sessionId=${sessionId}`,
      headers: { host: MainDomain, 'content-type': 'application/json' },
    });
    req.on('response', response => {
      let text = '';
      response.on('data', chunk => (text += chunk));
      response.on('end', () => resolve(text));
    });
    req.on('error', reject);
    req.flushHeaders();
    // split inside the 4-byte emoji
    const split = body.indexOf(Buffer.from('😀')) + 2;
    req.write(body.subarray(0, split));
    setTimeout(() => req.end(body.subarray(split)), 100);
  });
  expect(JSON.parse(res)).toEqual({ text: 'ü€😀' });
});

test('closes a WebSocket that sends a message over 1 MB', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${portOf(httpServer)}/test/ws?sessionId=${sessionId}`, {
    headers: { host: MainDomain },
  });
  const code = await new Promise<number>((resolve, reject) => {
    ws.on('open', () => ws.send(Buffer.alloc(2 * 1024 * 1024)));
    ws.on('message', () => reject(new Error('Answered the message')));
    ws.on('close', resolve);
    ws.on('error', () => null);
  });
  expect(code).toBe(1009);
});

function portOf(server: HttpServer | Http2Server): number {
  const internal = (server as any).httpServer ?? (server as any).http2Server;
  return (internal.address() as AddressInfo).port;
}

// One request on its own connection, closed after the answer
async function http2Request(path: string): Promise<void> {
  const client = http2.connect(`https://127.0.0.1:${portOf(http2Server)}`, {
    rejectUnauthorized: false,
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const stream = client.request({ ':path': path, ':authority': MainDomain });
      stream.on('response', () => null);
      stream.resume();
      stream.on('end', resolve);
      stream.on('error', reject);
      stream.end();
    });
  } finally {
    await new Promise<void>(resolve => client.close(() => resolve()));
  }
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !condition(); i += 1) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  expect(condition()).toBe(true);
}

function frame(type: number, flags: number, streamId: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(9);
  header.writeUIntBE(payload.length, 0, 3);
  header[3] = type;
  header[4] = flags;
  header.writeUInt32BE(streamId, 5);
  return Buffer.concat([header, payload]);
}
