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
