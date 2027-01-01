import * as http from 'node:http';
import { AddressInfo } from 'node:net';
import ApiRegistry from '../lib/ApiRegistry';

const registry = new ApiRegistry([
  { command: 'status', handler: async args => args.verbose },
  { command: 'users/list', handler: async () => 'list' },
  { command: 'size', handler: async args => args.text.length },
]);
let server: http.Server;
let base: string;
beforeAll(async () => {
  server = http.createServer((req, res) => {
    registry
      .handleHttpRoute(req, res)
      .then(handled => {
        if (!handled) res.writeHead(404).end();
      })
      .catch(() => res.writeHead(500).end('unhandled'));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

test('route preflight agrees with dispatch for queries and nested paths', async () => {
  expect(registry.hasHandlerForPath('/status/?verbose=1')).toBe(true);
  expect(registry.hasHandlerForPath('/users/list')).toBe(true);
  const status = await fetch(base + '/status/?verbose=1');
  expect(await status.json()).toMatchObject({ data: '1' });
  const list = await fetch(base + '/users/list');
  expect(await list.json()).toMatchObject({ data: 'list' });
});
test('only registered commands are routable', async () => {
  expect(registry.hasHandlerForPath('/toString')).toBe(false);
  expect((await fetch(base + '/toString')).status).toBe(404);
});
function post(body: string) {
  return fetch(base + '/size', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json' },
  });
}
test('bad JSON produces a structured client error', async () => {
  const response = await post('{');
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ data: { message: expect.any(String) } });
});
test('answers oversized requests and supports an explicitly larger limit', async () => {
  const body = JSON.stringify({ text: 'a'.repeat(1_500_000) });
  const rejected = await post(body);
  expect(rejected.status).toBe(413);
  expect(await rejected.json()).toMatchObject({ data: { message: expect.any(String) } });
  registry.maxPayloadKb = 2000;
  const accepted = await post(body);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toMatchObject({ data: 1_500_000 });
});
