import { TestLogger } from '@stag-org/unblocked-agent-testing';
import { createIpcSocketPath } from '@stag-org/commons/lib/IpcUtils';
import { nanoid } from 'nanoid';
import * as Fs from 'node:fs';
import * as Os from 'node:os';
import * as Path from 'node:path';
import CertificateGenerator from '../lib/CertificateGenerator';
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

test('each worker creates its own directory and closing prevents deferred listen', async () => {
  const root = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'worker-dirs-'));
  try {
    for (const name of ['one', 'two']) {
      const storageDir = Path.join(root, name);
      const worker = new CertificateGenerator({ storageDir });
      worker.close();
      await new Promise(resolve => setImmediate(resolve));
      expect(worker['ipcServer'].listening).toBe(false);
      expect(Fs.existsSync(storageDir)).toBe(true);
    }
  } finally {
    Fs.rmSync(root, { recursive: true, force: true });
  }
});
test('worker exit settles certificate initialization even before the first reply', async () => {
  const worker = new CertificateGenerator();
  worker['waitForConnect'].resolve();
  const pending = worker['generateCerts']('example.test');
  worker.close();
  await expect(pending).resolves.toBeUndefined();
  expect(worker['waitForInit'].isResolved).toBe(true);
});
test('a worker that never answers is released at the connection deadline', async () => {
  const socket = makeSocket();
  const session = { requestSocket: async () => {} } as unknown as MitmSocketSession;
  await expect(socket.connect(session, 1000)).rejects.toThrow(/Timeout connecting/);
  expect(socket.isClosing).toBe(true);
});

test.each([
  'remote error: tls: handshake failure',
  'i/o timeout',
  'HTTP_PROXY_ERR connection refused (502) Error: upstream unavailable',
])('IPC keeps the complete cause %s', message => {
  const socket = makeSocket();
  const reject = vi.fn();
  Object.assign(socket, { connectPromise: { reject, isResolved: false } });
  socket.onMessage({ status: 'error', error: message });
  const cause = reject.mock.calls[0][0];
  if (message.startsWith('HTTP_PROXY_ERR')) expect(cause.proxyStatusCode).toBe(502);
  else expect(cause.message).toContain(message);
  expect(socket.connectError).toBe(message);
});
test('a timed out certificate request leaves no retained entry', async () => {
  vi.useFakeTimers();
  try {
    const generator = Object.create(CertificateGenerator.prototype);
    Object.defineProperty(generator, 'waitForConnected', { value: Promise.resolve() });
    const pendingCertsById = new Map();
    Object.assign(generator, { pendingCertsById, sendIpcMessage: async () => {} });
    const rejected = expect(generator.generateCerts('example.test')).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(1);
    expect(pendingCertsById.size).toBe(1);
    await vi.advanceTimersByTimeAsync(10000);
    await rejected;
    expect(pendingCertsById.size).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test('long socket names stay within Darwin byte limits', () => {
  if (process.platform === 'win32') return;
  const name = 'é'.repeat(100);
  expect(Buffer.byteLength(createIpcSocketPath(name))).toBeLessThanOrEqual(103);
  expect(createIpcSocketPath(name)).not.toBe(createIpcSocketPath(name + 'b'));
});

test('a native connected message waits for the data channel before notifying callers', async () => {
  const socket = makeSocket();
  const connected = vi.fn(() => expect(socket.socket).toBeDefined());
  socket.on('connect', connected);
  let peer: net.Socket | undefined;
  const session = {
    requestSocket: async () => {
      socket.onMessage({ status: 'connected' });
      expect(connected).not.toHaveBeenCalled();
      peer = net.connect(socket.socketPath);
      await once(peer, 'connect');
    },
  } as unknown as MitmSocketSession;
  try {
    await socket.connect(session);
    expect(connected).toHaveBeenCalledTimes(1);
    expect(socket.ipcConnectionTime).toBeInstanceOf(Date);
  } finally {
    peer?.destroy();
    socket.close();
  }
});

test('worker exit after the control acknowledgement rejects the pending data connection', async () => {
  const socket = makeSocket();
  const session = {
    requestSocket: async () => {
      socket.onMessage({ status: 'connected' });
      socket.onExit();
    },
  } as unknown as MitmSocketSession;
  await expect(socket.connect(session)).rejects.toThrow(/process exited/);
});

test.each(['readErr', 'writeErr'])(
  'a %s control message preserves the paused response tail',
  async step => {
    const socket = makeSocket();
    let peer: net.Socket | undefined;
    const session = {
      requestSocket: async () => {
        peer = net.connect(socket.socketPath);
        await once(peer, 'connect');
        socket.onMessage({ status: 'connected' });
      },
    } as unknown as MitmSocketSession;
    try {
      await socket.connect(session);
      const stream = socket.socket!;
      stream.pause();
      peer!.end('response tail');
      await once(stream, 'readable');
      socket.onMessage({ status: 'error', 'error-step': step, error: 'reset' });
      socket.onMessage({ status: 'closing' });
      await new Promise(resolve => setImmediate(resolve));
      expect(socket.isReusable()).toBe(false);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk);
      expect(Buffer.concat(chunks).toString()).toBe('response tail');
      expect(socket.isClosing).toBe(true);
    } finally {
      peer?.destroy();
      socket.close();
    }
  },
);
