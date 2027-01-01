import ConnectionToCore from '../lib/ConnectionToCore';
import EmittingTransportToCore from '../lib/EmittingTransportToCore';

const turn = () => new Promise<void>(resolve => setImmediate(resolve));
const request = { command: 'test', args: [] as [] };
function setup() {
  const peer = new EmittingTransportToCore();
  const connection = new ConnectionToCore(peer);
  return { peer, connection };
}

test('closing during automatic initialization cannot report connected or send application work', async () => {
  const { peer, connection } = setup();
  const sent = vi.fn();
  const connected = vi.fn();
  peer.on('outbound', sent);
  connection.on('connected', connected);
  connection.hooks.afterConnectFn = async () => {
    await connection.sendRequest(request);
  };
  const result = connection.sendRequest(request).then(
    () => 'ok',
    () => 'closed',
  );
  await turn();
  peer.disconnect();
  await turn();
  expect(connected).not.toHaveBeenCalled();
  expect(sent).toHaveBeenCalledOnce();
  expect(await Promise.race([result, turn()])).toBe('closed');
});
test('disconnect settles every concurrent initialization RPC', async () => {
  const { peer, connection } = setup();
  const settled = vi.fn();
  connection.hooks.afterConnectFn = async () => {
    await Promise.allSettled([
      connection.sendRequest(request),
      connection.sendRequest(request),
    ]).then(settled);
  };
  const connecting = connection.connect().catch(() => undefined);
  await turn();
  peer.disconnect();
  await turn();
  expect(settled).toHaveBeenCalledOnce();
  expect(connection['pendingMessages']['dontCancelIds'].size).toBe(0);
  await connecting;
});
test('the request budget covers the handshake without sending after timeout', async () => {
  vi.useFakeTimers();
  let release!: () => void;
  const { peer, connection } = setup();
  const sent = vi.fn();
  peer.on('outbound', sent);
  connection.hooks.afterConnectFn = () =>
    new Promise<void>(resolve => {
      release = resolve;
    });
  const result = connection.sendRequest(request, 50).catch(error => error.name);
  try {
    await vi.advanceTimersByTimeAsync(51);
    expect(await Promise.race([result, Promise.resolve('pending')])).toBe('TimeoutError');
    release();
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).not.toHaveBeenCalled();
  } finally {
    release();
    await vi.advanceTimersByTimeAsync(100);
    vi.useRealTimers();
    await connection.disconnect();
  }
});
test('a failing observer cannot strand pending requests or skip cleanup', async () => {
  const { connection } = setup();
  await connection.connect();
  const cleanup = vi.fn();
  connection.hooks.afterDisconnectHook = cleanup;
  connection.on('disconnected', () => {
    throw new Error('observer');
  });
  const pending = connection.sendRequest(request).then(
    () => 'ok',
    () => 'closed',
  );
  await turn();
  await connection['onConnectionTerminated']().catch(() => null);
  expect(await Promise.race([pending, turn()])).toBe('closed');
  expect(cleanup).toHaveBeenCalledOnce();
  expect(connection.connectAction).toBeFalsy();
});
test('explicit shutdown joins the asynchronous transport and termination hook', async () => {
  const { connection, peer } = setup();
  await connection.connect();
  const order: string[] = [];
  peer.disconnect = async () => {
    await turn();
    await turn();
    order.push('transport');
    peer.emit('disconnected');
  };
  connection.hooks.afterDisconnectHook = async () => {
    await turn();
    order.push('hook');
  };
  await connection.disconnect();
  order.push('returned');
  await turn();
  await turn();
  expect(order).toEqual(['transport', 'hook', 'returned']);
});

test('emitting transports and their callers observe one shared shutdown hook', async () => {
  const { connection } = setup();
  await connection.connect();
  const order: string[] = [];
  connection.hooks.afterDisconnectHook = async () => {
    await turn();
    order.push('hook');
  };
  await connection.disconnect();
  order.push('returned');
  await turn();
  expect(order).toEqual(['hook', 'returned']);
});
