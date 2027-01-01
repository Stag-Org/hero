import { EventEmitter } from 'node:events';
import ConnectionToClient from '../lib/ConnectionToClient';
import EmittingTransportToClient from '../lib/EmittingTransportToClient';
import WsTransportToClient from '../lib/WsTransportToClient';

function setup() {
  const socket = Object.assign(new EventEmitter(), {
    readyState: 1,
    close: vi.fn(),
    terminate: vi.fn(),
    ping: vi.fn(),
  });
  const peer = new WsTransportToClient(socket as any, { socket: {} } as any);
  const connection = new ConnectionToClient(peer, {});
  const disconnected = vi.fn();
  peer.on('disconnected', disconnected);
  return { socket, peer, disconnected, connection };
}
test('keep-alive expiry terminates the idle socket', async () => {
  vi.useFakeTimers();
  try {
    const { socket, peer, connection } = setup();
    vi.advanceTimersByTime(40_000);
    expect(peer.isConnected).toBe(false);
    await connection.disconnectPromise;
    expect(socket.terminate).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
test('one closure produces one transport notification', async () => {
  const { socket, peer, connection, disconnected } = setup();
  socket.emit('close');
  await connection.disconnectPromise;
  peer.disconnect();
  expect(disconnected).toHaveBeenCalledTimes(1);
});
test('transport shutdown failures reject the shared disconnect promise', async () => {
  const error = new Error('shutdown failed');
  const peer = Object.assign(new EmittingTransportToClient(), {
    disconnect: vi.fn(async () => {
      throw error;
    }),
  });
  const connection = new ConnectionToClient(peer, {});
  const ended = vi.fn();
  connection.on('disconnected', ended);
  const first = connection.disconnect();
  expect(connection.disconnect()).toBe(first);
  await expect(first).rejects.toBe(error);
  expect(ended).toHaveBeenCalledOnce();
  expect(peer.disconnect).toHaveBeenCalledOnce();
});
test('metadata does not accumulate on reused caller arguments', async () => {
  const peer = new EmittingTransportToClient();
  const handler = vi.fn(async () => 'ok');
  const connection = new ConnectionToClient(peer, { query: handler });
  const args = ['value'];
  for (const id of ['1', '2']) {
    connection.handlerMetadata = { id };
    const done = peer.waitOn('outbound');
    peer.emit('message', { command: 'query', messageId: id, args });
    await done;
  }
  expect(args).toEqual(['value']);
  expect(handler.mock.calls).toEqual([
    ['value', { id: '1' }],
    ['value', { id: '2' }],
  ]);
  await connection.disconnect();
});
