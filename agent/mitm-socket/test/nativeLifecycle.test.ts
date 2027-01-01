import { TestLogger } from '@stag-org/unblocked-agent-testing';
import { createIpcSocketPath } from '@stag-org/commons/lib/IpcUtils';
import { nanoid } from 'nanoid';
import * as net from 'net';
import { once } from 'events';
import MitmSocket from '../index';
import MitmSocketSession from '../lib/MitmSocketSession';

const log = TestLogger.forTest(module);
function makeSocket(port = 80): MitmSocket {
  return new MitmSocket('long'.repeat(100), log, {
    host: '127.0.0.1',
    port: String(port),
    isSsl: false,
    servername: 'localhost',
    keepAlive: false,
  });
}

test('an occupied control path rejects before spawning and leaves the listener intact', async () => {
  const ipcSocketPath = createIpcSocketPath(`busy-${nanoid()}`);
  const other = net.createServer(socket => socket.end());
  other.listen(ipcSocketPath);
  await once(other, 'listening');
  const session = new MitmSocketSession(log, { ipcSocketPath });
  try {
    await expect(session.waitForConnected).rejects.toThrow();
    expect(session.pid).toBeUndefined();
    const client = net.connect(ipcSocketPath);
    await once(client, 'connect');
    client.destroy();
  } finally {
    session.close();
    other.close();
  }
});

test('startup errors and early worker exits reject readiness even for later waiters', async () => {
  for (const kind of ['spawn', 'exit', 'close']) {
    const session = new MitmSocketSession(log, {});
    if (kind === 'spawn') session['onError'](new Error('spawn failed'));
    else if (kind === 'exit') session['onExit'](1);
    else session.close();
    await expect(session.waitForConnected).rejects.toThrow(/spawn failed|exited|Canceling/);
    expect(session['ipcServer'].listening).toBe(false);
    session.close();
  }
});

test('worker exit cannot report success while the data socket is still connecting', async () => {
  const socket = makeSocket();
  const session = { requestSocket: async () => socket.onExit() } as unknown as MitmSocketSession;
  await expect(socket.connect(session)).rejects.toThrow(/process exited/);
  expect(socket.isClosing).toBe(true);
});

test('a listener error or close settles a pending connection', async () => {
  for (const event of ['error', 'close']) {
    const socket = makeSocket();
    const session = { requestSocket: async () => {} } as unknown as MitmSocketSession;
    const connecting = socket.connect(session);
    if (event === 'error') socket['server'].emit('error', new Error('bind failure'));
    else socket.close();
    await expect(connecting).rejects.toThrow(/bind failure|Failed to connect|closed/i);
  }
});

test('a close-delimited response delivers all bytes and ends the data stream', async () => {
  const body = 'x'.repeat(128 * 1024);
  const message = `HTTP/1.0 200 OK\r\n\r\n${body}`;
  const server = net.createServer();
  const disconnected = new Promise<void>((resolve, reject) => {
    server.once('connection', peer => {
      // The worker uses SO_LINGER=0 on the origin side. Only allow its reset
      // after the server completed the response. The reader must still see EOF.
      peer.once('error', (error: NodeJS.ErrnoException) => {
        if (!peer.writableFinished || error.code !== 'ECONNRESET') reject(error);
      });
      peer.once('close', () => resolve());
      peer.once('data', () => peer.end(message));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const socket = makeSocket((server.address() as net.AddressInfo).port);
  const session = new MitmSocketSession(log, {});
  try {
    await socket.connect(session);
    const stream = socket.socket!;
    stream.write('GET / HTTP/1.0\r\n\r\n');
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk);
    expect(Buffer.concat(chunks).toString()).toEqual(message);
    await disconnected;
  } finally {
    socket.close();
    session.close();
    server.close();
  }
});
