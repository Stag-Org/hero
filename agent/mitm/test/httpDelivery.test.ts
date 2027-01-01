import HeadersHandler from '../handlers/HeadersHandler';
import { EventEmitter } from 'events';
import { PassThrough, Readable, Writable } from 'stream';
import { constants } from 'http2';
import HttpRequestHandler from '../handlers/HttpRequestHandler';
import DirectHttpRequest from '../lib/DirectHttpRequest';
import abortUpstream from '../lib/abortUpstream';

function handlerWith(context: object): HttpRequestHandler {
  return Object.assign(Object.create(HttpRequestHandler.prototype), { context });
}

test('a direct setup failure closes a lease even before request assignment', () => {
  const socket = { close: vi.fn() };
  const direct = Object.assign(Object.create(DirectHttpRequest.prototype), {
    context: { proxyToServerMitmSocket: socket },
  });
  direct.abort();
  direct.abort();
  expect(socket.close).toHaveBeenCalledTimes(1);
});

test('cancellation closes only the current stream on a shared connection', () => {
  const socket = { close: vi.fn() };
  const request = { close: vi.fn() };
  abortUpstream({
    isServerHttp2: true,
    proxyToServerRequest: request,
    proxyToServerMitmSocket: socket,
  } as any);
  expect(request.close).toHaveBeenCalledWith(constants.NGHTTP2_CANCEL);
  expect(socket.close).not.toHaveBeenCalled();
});

test('failed upstream bodies cannot complete the downstream response successfully', () => {
  for (const h2 of [false, true]) {
    const socket = { close: vi.fn() };
    const response = {
      headersSent: true,
      stream: h2 ? { close: vi.fn() } : undefined,
      socket: { destroy: vi.fn() },
      end: vi.fn(),
    };
    const handler = handlerWith({
      setState: vi.fn(),
      url: new URL('http://localhost/'),
      events: { close: vi.fn() },
      requestSession: { isClosing: true, emit: vi.fn() },
      proxyToServerMitmSocket: socket,
      proxyToClientResponse: response,
    });
    handler['onError']('read', new Error('body interrupted'));
    expect(socket.close).toHaveBeenCalledTimes(1);
    if (h2) expect(response.stream?.close).toHaveBeenCalledWith(constants.NGHTTP2_INTERNAL_ERROR);
    else expect(response.socket.destroy).toHaveBeenCalledTimes(1);
    expect(response.end).not.toHaveBeenCalled();
  }
});

test('all request bytes survive a delayed body hook', async () => {
  const source = new PassThrough();
  const chunks: Buffer[] = [];
  const upstream = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(chunk);
      done();
    },
  });
  const handler = handlerWith({
    setState: vi.fn(),
    clientToProxyRequest: source,
    proxyToServerRequest: upstream,
    events: {
      once: (stream: EventEmitter, event: string, cb: () => void) => stream.once(event, cb),
    },
    proxyToServerMitmSocket: { closedPromise: { promise: new Promise(() => {}) } },
    requestSession: {
      maxRecordedBodyBytes: 1024,
      willSendHttpRequestBody: async () => {
        source.end(Buffer.from('complete body'));
        await new Promise(resolve => setImmediate(resolve));
      },
    },
  });
  Object.assign(handler, {
    createProxyToServerRequest: async () => upstream,
    forwardEarlyHints: vi.fn(),
    onResponse: vi.fn(),
    onError: (_kind: string, error: Error) => {
      throw error;
    },
  });
  upstream.on('finish', () => upstream.emit('response', {}));
  await handler.onRequest();
  expect(Buffer.concat(chunks).toString()).toBe('complete body');
});

test('a downstream close before or during end releases the completed upstream lease', async () => {
  for (const destroyed of [false, true]) {
    const response = Object.assign(new EventEmitter(), {
      destroyed,
      end: vi.fn(() => response.emit('close')),
    });
    const freeSocket = vi.fn();
    const handler = handlerWith({
      setState: vi.fn(),
      proxyToClientResponse: response,
      serverToProxyResponse: Readable.from([]),
      requestSession: {
        willSendHttpResponseBody: vi.fn(),
        requestAgent: { freeSocket },
        emit: vi.fn(),
      },
      cacheHandler: { onResponseEnd: vi.fn() },
    });
    await handler['writeResponse']();
    expect(freeSocket).toHaveBeenCalledTimes(1);
    expect(response.end).toHaveBeenCalledTimes(destroyed ? 0 : 1);
    expect(response.eventNames()).toEqual([]);
  }
});

test('delivers a 413 before a blocked upload finishes', async () => {
  const upstream = new PassThrough();
  const onResponse = vi.fn();
  const handler = handlerWith({
    clientToProxyRequest: new PassThrough(),
    events: {
      once: (stream: EventEmitter, event: string, cb: () => void) => stream.once(event, cb),
    },
    proxyToServerMitmSocket: { closedPromise: { promise: new Promise(() => {}) } },
  });
  Object.assign(handler, {
    createProxyToServerRequest: async () => upstream,
    forwardEarlyHints: vi.fn(),
    onResponse,
    writeRequest: async () => {
      upstream.emit('response', { statusCode: 413 });
      await new Promise(() => {});
    },
  });
  void handler.onRequest();
  await new Promise(resolve => setImmediate(resolve));
  expect(onResponse).toHaveBeenCalledWith({ statusCode: 413 }, undefined, undefined);
});

test('each link in a combined Early Hints field is passed separately', () => {
  const writeEarlyHints = vi.fn();
  const handler = handlerWith({ proxyToClientResponse: { writeEarlyHints } });
  (handler as any).writeEarlyHints({
    link: '</one>; rel=preload; title="a, b", </two>; rel=preload',
  });
  expect(writeEarlyHints).toHaveBeenCalledWith({
    link: ['</one>; rel=preload; title="a, b"', '</two>; rel=preload'],
  });
});
test('redirects handle mixed case locations and exclude non-followed statuses', () => {
  const location = (status: number) =>
    HeadersHandler.checkForRedirectResponseLocation({
      status,
      url: new URL('https://example.test/'),
      responseHeaders: { lOcAtIoN: '/next' },
    } as any);
  expect(location(302)?.pathname).toBe('/next');
  expect(location(300)).toBeUndefined();
  expect(location(305)).toBeUndefined();
});

test('an error after releasing a socket cannot abort its next borrower', () => {
  const socket = { close: vi.fn() };
  const direct = Object.assign(Object.create(DirectHttpRequest.prototype), {
    released: true,
    context: { proxyToServerMitmSocket: socket },
  });
  direct.abort();
  expect(socket.close).not.toHaveBeenCalled();
});
