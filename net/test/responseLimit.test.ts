import { AddressInfo, Server } from 'ws';
import WsTransportToCore from '../lib/WsTransportToCore';

test('accepts a configured receive limit above the default and enforces small limits', async () => {
  const server = new Server({ host: '127.0.0.1', port: 0 });
  await new Promise(resolve => server.once('listening', resolve));
  const url = 'ws://127.0.0.1:' + (server.address() as AddressInfo).port;
  const maxResponseBytes = 128 * 1024 * 1024;
  const larger = new WsTransportToCore(url, { maxResponseBytes });
  const smaller = new WsTransportToCore(url, { maxResponseBytes: 32 });
  try {
    await larger.connect();
    expect((larger['webSocket'] as any)._receiver._maxPayload).toBe(maxResponseBytes);
    await smaller.connect();
    const message = larger.waitOn('message', undefined, 3000);
    const closed = smaller.waitOn('disconnected', undefined, 3000);
    const text = 'x'.repeat(256);
    for (const client of server.clients) client.send(JSON.stringify({ text }));
    await expect(message).resolves.toEqual({ text });
    await closed;
    expect(smaller.isConnected).toBe(false);
  } finally {
    larger.disconnect();
    smaller.disconnect();
    for (const client of server.clients) client.terminate();
    await new Promise(resolve => server.close(resolve));
  }
});
test.each([0, -1, 2.5, Infinity, 2 ** 31])(
  'does not disable the receive bound with %s',
  maxResponseBytes => {
    expect(() => new WsTransportToCore('ws://localhost', { maxResponseBytes })).toThrow(RangeError);
  },
);
