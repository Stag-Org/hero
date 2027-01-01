import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import RequestSession from '../handlers/RequestSession';
import DnsOverTlsSocket from '../lib/DnsOverTlsSocket';
import LocalDnsOverTlsServer from './LocalDnsOverTlsServer';

// A local DNS-over-TLS resolver, so these tests don't depend on public resolvers (see LocalDnsOverTlsServer
// for the names it treats specially).
let server: LocalDnsOverTlsServer;
let requestSession: RequestSession;

beforeAll(async () => {
  server = await LocalDnsOverTlsServer.start();
  requestSession = new RequestSession('DnsOverTlsSocket.test', {}, TestLogger.forTest(module));
  Helpers.onClose(() => requestSession.close(), true);
});

afterAll(Helpers.afterAll);

function createDnsSocket(): DnsOverTlsSocket {
  const socket = new DnsOverTlsSocket(
    { dnsOverTlsConnection: server.dnsOverTlsConnection },
    requestSession,
  );
  Helpers.onClose(() => socket.close());
  return socket;
}

function pendingQueries(socket: DnsOverTlsSocket): number {
  return (socket as any).pending.size;
}

test('should look up a record', async () => {
  const socket = createDnsSocket();
  const response = await socket.lookupARecords('a.test');
  expect(response.answers).toHaveLength(1);
  expect(pendingQueries(socket)).toBe(0);
});

test('should reuse its connection for later lookups', async () => {
  const socket = createDnsSocket();
  const connectionsBefore = server.connections.length;
  expect((await socket.lookupARecords('first-of-two.test')).answers).toHaveLength(1);
  expect((await socket.lookupARecords('second-of-two.test')).answers).toHaveLength(1);
  expect(server.connections.length - connectionsBefore).toBe(1);
});

test('should look up several records at once on one connection', async () => {
  const socket = createDnsSocket();
  const connectionsBefore = server.connections.length;
  const names = ['parallel-1.test', 'parallel-2.test', 'parallel-3.test'];
  const responses = await Promise.all(names.map(name => socket.lookupARecords(name)));
  // each answer is matched to its own query by id
  expect(responses.map(x => x.answers[0].name)).toEqual(names);
  expect(server.connections.length - connectionsBefore).toBe(1);
  expect(pendingQueries(socket)).toBe(0);
});

test('should re-send unanswered queries once when the resolver closes the connection', async () => {
  const socket = createDnsSocket();
  await socket.lookupARecords('first.test');

  const sentQuery = new Promise<void>(resolve => {
    server.onQuery = name => {
      if (name === 'unanswered-once.test') resolve();
    };
  });
  const lookup = socket.lookupARecords('unanswered-once.test');
  await sentQuery;
  server.onQuery = () => null;
  // the resolver ends the connection while the query is in flight (eof), so it's sent again
  for (const connection of server.connections) connection.end();

  const response = await lookup;
  expect(response.answers).toHaveLength(1);
  expect(server.queriesByName.get('unanswered-once.test')).toBe(2);
  expect(pendingQueries(socket)).toBe(0);
});

test('should look up records on a connection it re-opened', async () => {
  const socket = createDnsSocket();
  expect((await socket.lookupARecords('before-reconnect.test')).answers).toHaveLength(1);
  // @ts-ignore - the resolver ended the connection (eof)
  socket.mitmSocket.emit('eof');
  const responses = await Promise.all([
    socket.lookupARecords('after-reconnect.test'),
    socket.lookupARecords('also-after-reconnect.test'),
  ]);
  expect(responses.map(x => x.answers.length)).toEqual([1, 1]);
  expect(pendingQueries(socket)).toBe(0);
});

test('should re-send unanswered queries once when the resolver resets the connection', async () => {
  const socket = createDnsSocket();
  await socket.lookupARecords('before-reset.test');

  // the connection breaks without an orderly end, so it closes without an eof
  const response = await socket.lookupARecords('reset-once.test');
  expect(response.answers).toHaveLength(1);
  expect(server.queriesByName.get('reset-once.test')).toBe(2);
  expect(pendingQueries(socket)).toBe(0);
  expect(socket.isActive).toBe(true);
});

test('should give up on a query when the resolver closes the connection again', async () => {
  const socket = createDnsSocket();
  await socket.lookupARecords('before-end.test');

  await expect(socket.lookupARecords('end-always.test')).rejects.toThrow('closed twice');
  expect(server.queriesByName.get('end-always.test')).toBe(2);
  expect(pendingQueries(socket)).toBe(0);
});

test('should forget queries that time out', async () => {
  const socket = createDnsSocket();
  await expect(socket.lookupARecords('never.test')).rejects.toThrow('Timeout');
  expect(pendingQueries(socket)).toBe(0);
  expect((await socket.lookupARecords('after-timeout.test')).answers).toHaveLength(1);
}, 10e3);

test('retries a failed resolver connection with a clean receive buffer', async () => {
  const socket = createDnsSocket();
  const connect = vi.spyOn(socket as any, 'connect').mockRejectedValueOnce(new Error('offline'));
  await expect(socket.lookupARecords('first.test')).rejects.toThrow('offline');
  (socket as any).buffer = Buffer.from([0xff]);
  expect((await socket.lookupARecords('a.test')).answers).toHaveLength(1);
  expect(connect).toHaveBeenCalledTimes(2);
});

test('close rejects outstanding queries immediately', async () => {
  const socket = createDnsSocket();
  const internal = socket as any;
  internal.mitmSocket = { socket: { write: vi.fn() }, close: vi.fn() };
  const result = internal.getDnsResponse('pending.test');
  expect(pendingQueries(socket)).toBe(1);
  socket.close();
  expect(pendingQueries(socket)).toBe(0);
  await expect(result).rejects.toThrow(/Disconnecting/);
});

test('occupied transaction ids cannot be overwritten', () => {
  const socket = createDnsSocket();
  const internal = socket as any;
  internal.mitmSocket = { socket: { write: vi.fn() }, close: vi.fn() };
  const has = vi
    .spyOn(internal.pending, 'has')
    .mockReturnValueOnce(true)
    .mockReturnValueOnce(false);
  const id = internal.query({ type: 'A', class: 'IN', name: 'local.test' });
  expect(id).toBe((Number(has.mock.calls[0][0]) + 1) % 65536);
  expect(has).toHaveBeenCalledTimes(2);
  socket.close();
});
