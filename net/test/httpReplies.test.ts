import * as http from 'node:http';
import { AddressInfo } from 'node:net';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import HttpTransportToCore from '../lib/HttpTransportToCore';

let server: http.Server;
let transport: HttpTransportToCore;
let reply: (res: http.ServerResponse) => void;
const payload = { command: 'query', messageId: '1', args: [] };
beforeEach(async () => {
  server = http.createServer((req, res) => {
    req.resume();
    res.setHeader('content-type', 'application/json');
    reply(res);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  transport = new HttpTransportToCore('http://127.0.0.1:' + (server.address() as AddressInfo).port);
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
  await transport.disconnect();
});
test('a top-level serialized error is scoped to the original request', async () => {
  reply = res => {
    res.statusCode = 500;
    res.end(TypeSerializer.stringify(new Error('failed')));
  };
  const result = transport.waitOn('message');
  await transport.send(payload);
  expect(await result).toMatchObject({ responseId: '1', data: expect.any(Error) });
  expect((await result).data.message).toBe('failed');
});
test('a different response id cannot complete another call', async () => {
  reply = res => res.end(JSON.stringify({ responseId: '2', data: 'wrong' }));
  const result = transport.waitOn('message');
  await transport.send(payload);
  expect(await result).toMatchObject({ responseId: '1', data: expect.any(Error) });
});
test('disconnect waits until the body and its message have been delivered', async () => {
  const order: string[] = [];
  const headers = new Promise<http.ServerResponse>(resolve => {
    reply = res => {
      res.write('{"data":');
      resolve(res);
    };
  });
  transport.on('message', () => order.push('message'));
  transport.on('disconnected', () => order.push('disconnect'));
  const sending = transport.send(payload);
  const pendingResponse = await headers;
  const [request] = transport['pendingRequestsToPromise'].keys();
  if (request && !('res' in request && request.res)) {
    await new Promise(resolve => request.once('response', resolve));
  }
  const closing = transport.disconnect();
  await new Promise(resolve => setImmediate(resolve));
  pendingResponse.end('42}');
  await Promise.all([sending, closing]);
  expect(order).toEqual(['message', 'disconnect']);
  expect(transport['pendingRequestsToPromise'].size).toBe(0);
});
test('failed requests leave no tracking entries', async () => {
  reply = res => res.destroy();
  await expect(transport.send(payload)).rejects.toThrow();
  expect(transport['pendingRequestsToPromise'].size).toBe(0);
});
