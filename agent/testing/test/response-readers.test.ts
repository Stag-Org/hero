import { EventEmitter } from 'node:events';
import http = require('node:http');
import https = require('node:https');
import { PassThrough } from 'node:stream';
import { httpRequest, httpGetWithSocket } from '../helpers';

afterEach(() => vi.restoreAllMocks());

function request(socketMode = false) {
  const body = new PassThrough();
  // Keep the baseline stream error observable even if the helper forgot a listener.
  body.on('error', () => {});
  const clientRequest = Object.assign(new EventEmitter(), { end() {} });
  const socket = new EventEmitter();
  const deliver = (callback: Function) => {
    // Observe a rejected callback separately from the request promise under test.
    Promise.resolve(callback(body)).catch(() => {});
    return clientRequest;
  };
  const url = 'http://localhost/example';
  if (socketMode) {
    vi.spyOn(https, 'get').mockImplementation(((
      _url: unknown,
      _opts: unknown,
      callback: Function,
    ) => deliver(callback)) as any);
  } else {
    vi.spyOn(http, 'request').mockImplementation(((_opts: unknown, callback: Function) =>
      deliver(callback)) as any);
  }
  const pending = socketMode
    ? httpGetWithSocket(url, {}, socket as any)
    : httpRequest(url, 'GET', '');
  return { body, pending, socket };
}

test('decode a split multibyte character once', async () => {
  const { body, pending } = request();
  const bytes = Buffer.from('A🌱Z');
  body.write(bytes.subarray(0, 3));
  await new Promise(resolve => setImmediate(resolve));
  body.end(bytes.subarray(3));
  await expect(pending).resolves.toBe('A🌱Z');
});

describe.each([false, true])('with provided socket: %s', mode => {
  test('propagate errors after receiving headers', async () => {
    const { body, pending } = request(mode);
    const error = new Error('body interrupted');
    const observed = pending.catch(e => e);
    body.write('partial');
    body.destroy(error);
    await new Promise(resolve => setImmediate(resolve));
    expect(await Promise.race([observed, Promise.resolve('pending')])).toBe(error);
  });
  test('a complete response resolves normally', async () => {
    const { body, pending } = request(mode);
    body.end('complete');
    await expect(pending).resolves.toBe('complete');
  });
});
