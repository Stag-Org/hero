import { EventEmitter } from 'node:events';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import SocketPool from '../lib/SocketPool';

function poolForTest(): SocketPool {
  return new SocketPool(
    'https://example.test',
    1,
    Object.assign(new EventEmitter(), { logger: TestLogger.forTest(module) }) as any,
  );
}
test('WebSocket close leaves the HTTP connection budget unchanged', async () => {
  const pool = poolForTest();
  const socket = Object.assign(new EventEmitter(), { isWebsocket: true, isHttp2: () => false });
  await pool.getSocket(true, async () => socket as any);
  socket.emit('close');
  expect((pool as any).pooled).toBe(0);
  pool.close();
});

test('graceful GOAWAY drains active streams before closing transport', () => {
  const pool = poolForTest();
  const socket = Object.assign(new EventEmitter(), { close: vi.fn() });
  const client = Object.assign(new EventEmitter(), { close: vi.fn() });
  pool.registerHttp2Session(client as any, socket as any, {} as any);
  client.emit('goaway', 0);
  expect(pool.getHttp2Session()).toBeUndefined();
  expect(socket.close).not.toHaveBeenCalled();
  client.emit('close');
  expect(socket.close).toHaveBeenCalledTimes(1);
  pool.close();
});

test('a queued HTTP request cannot delay an upgrade or replace negotiated ALPN', async () => {
  const pool = poolForTest();
  const create = (alpn: string) =>
    Object.assign(new EventEmitter(), { alpn, isHttp2: () => false, close: vi.fn() }) as any;
  const http = create('h2');
  const ws = create('http/1.1');
  await pool.getSocket(false, async () => http);
  const queued = pool.getSocket(false, async () => {
    throw new Error('expected reuse');
  });
  await new Promise(resolve => setImmediate(resolve));
  expect(await pool.getSocket(true, async () => ws)).toBe(ws);
  expect(pool.alpn).toBe('h2');
  pool.freeSocket(http);
  expect(await queued).toBe(http);
  for (const socket of [http, ws]) socket.emit('close');
  expect((pool as any).events.registeredEventListeners.size).toBe(0);
  pool.close();
}, 2000);

test('shared sessions never become idle sockets and stop accepting requests after EOF', () => {
  const pool = poolForTest();
  const socket = Object.assign(new EventEmitter(), { close: vi.fn(), receivedEOF: false });
  const client = Object.assign(new EventEmitter(), { close: vi.fn() });
  pool.registerHttp2Session(client as any, socket as any, {} as any);
  pool.freeSocket(socket as any);
  expect((pool as any).free.size).toBe(0);
  socket.receivedEOF = true;
  expect(pool.getHttp2Session()).toBeUndefined();
  socket.emit('close');
  expect(client.listenerCount('goaway')).toBe(0);
  pool.close();
});
