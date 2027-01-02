import WebSocket from 'ws';
import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import { WebsocketTransport } from '../lib/WebsocketTransport';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { PipeTransport } from '../lib/PipeTransport';

test('keeps a UTF-8 character that is split across pipe chunks (#198)', () => {
  const messages: string[] = [];
  const transport = {
    connectedPromise: new Resolvable<void>(),
    pendingMessage: '',
    pendingChunks: [] as Buffer[],
    emit: (message: string) => messages.push(message),
  };
  const onData = (PipeTransport.prototype as any).onData as (buffer: Buffer) => void;

  const first = JSON.stringify({ id: 1, result: { value: 'héllo — 日本' } });
  const second = JSON.stringify({ id: 2, result: { value: '✓' } });
  const bytes = Buffer.concat([
    Buffer.from(first),
    Buffer.from([0]),
    Buffer.from(second),
    Buffer.from([0]),
  ]);
  // split inside "日" (3 bytes) and inside "✓"
  const splitA = Buffer.from(first).indexOf(Buffer.from('日')) + 1;
  const splitB = Buffer.from(first).length + 1 + Buffer.from(second).indexOf(Buffer.from('✓')) + 2;
  onData.call(transport, bytes.subarray(0, splitA));
  onData.call(transport, bytes.subarray(splitA, splitB));
  onData.call(transport, bytes.subarray(splitB));

  expect(messages).toEqual([first, second]);
});

test.each(['callback', 'error', 'throw'])(
  'disconnect once on a late write failure (%s)',
  async failure => {
    const read = new PassThrough();
    const write = new PassThrough();
    const transport = new PipeTransport({ stdio: [null, null, null, write, read] } as any);
    const receive = vi.fn();
    transport.onMessageFn = receive;
    const closed = vi.fn();
    transport.onCloseFns.push(closed);
    read.write(Buffer.from('queued\0'));
    await transport.connectedPromise;
    const error = Object.assign(new Error('closed'), { code: 'EPIPE' });
    if (failure === 'error') write.emit('error', error);
    else {
      write.write = ((_data: string, callback: (err: Error) => void) => {
        if (failure === 'throw') throw error;
        callback(error);
        return false;
      }) as any;
      transport.send('request');
    }
    write.emit('error', error);
    await new Promise(resolve => setImmediate(resolve));
    expect(receive).not.toHaveBeenCalled();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(transport.send('another')).toBe(false);
    read.destroy();
    write.destroy();
  },
);

test('a late endpoint cannot reopen a closed transport', async () => {
  const endpoint = new Resolvable<string>();
  const transport = new WebsocketTransport(endpoint.promise);
  transport.close();
  endpoint.resolve('ws://127.0.0.1:1');
  await expect(transport.connectedPromise.promise).rejects.toThrow('closed');
  expect(transport.url).toBeUndefined();
  expect(transport.send('request')).toBe(false);
});

test('large DevTools responses retain a finite limit above 100 MiB', async () => {
  const server = new WebSocket.Server({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP port');
  const transport = new WebsocketTransport(Promise.resolve('ws://127.0.0.1:' + address.port));
  try {
    await transport.connectedPromise.promise;
    expect((transport as any).webSocket._receiver._maxPayload).toBe(256 * 1024 * 1024);
  } finally {
    transport.close();
    server.close();
  }
});
