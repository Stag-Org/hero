import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { connect } from 'node:net';
import { once } from 'node:events';
import { readHttp2Response, runHttp2Server } from '../helpers';

function start() {
  const stream = new PassThrough();
  const client = Object.assign(new EventEmitter(), { request: () => stream });
  client.on('error', () => {});
  stream.on('error', () => {});
  const response = readHttp2Response(client as any, { ':path': '/' }).catch(e => e);
  return { client, stream, response };
}
test.each(['aborted', 'close', 'error', 'session-error'])(
  'reject %s before response headers',
  async event => {
    const { stream, client, response } = start();
    await Promise.resolve();
    const error = new Error('no response');
    if (event === 'session-error') client.emit('error', error);
    else stream.emit(event, error);
    await new Promise(resolve => setImmediate(resolve));
    const result = await Promise.race([response, Promise.resolve('pending')]);
    expect(result).toBeInstanceOf(Error);
    expect(stream.listenerCount('response')).toBe(0);
    expect(client.listenerCount('error')).toBe(1);
  },
);
test('read a complete body after a response', async () => {
  const { stream, response } = start();
  await Promise.resolve();
  stream.emit('response', { ':status': 200 });
  stream.end('done');
  expect(await response).toBe('done');
});
test('stop a stalled request', async () => {
  vi.useFakeTimers();
  try {
    const { stream, response } = start();
    await vi.advanceTimersByTimeAsync(30000);
    expect(await Promise.race([response, Promise.resolve('pending')])).toBeInstanceOf(Error);
    expect(stream.destroyed).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test('close a fixture while a client has not started its TLS handshake', async () => {
  const fixture = await runHttp2Server(() => {});
  const accepted = once(fixture.server, 'connection');
  const socket = connect(fixture.port, '127.0.0.1');
  try {
    await accepted;
    const closed = once(socket, 'close');
    await fixture.close();
    await closed;
  } finally {
    socket.destroy();
    await fixture.close();
  }
}, 5000);
