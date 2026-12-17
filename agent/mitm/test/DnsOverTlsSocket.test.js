"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const RequestSession_1 = require("../handlers/RequestSession");
const DnsOverTlsSocket_1 = require("../lib/DnsOverTlsSocket");
const LocalDnsOverTlsServer_1 = require("./LocalDnsOverTlsServer");
// A local DNS-over-TLS resolver, so these tests don't depend on public resolvers (see LocalDnsOverTlsServer
// for the names it treats specially).
let server;
let requestSession;
beforeAll(async () => {
    server = await LocalDnsOverTlsServer_1.default.start();
    requestSession = new RequestSession_1.default('DnsOverTlsSocket.test', {}, unblocked_agent_testing_1.TestLogger.forTest(module));
    unblocked_agent_testing_1.Helpers.onClose(() => requestSession.close(), true);
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
function createDnsSocket() {
    const socket = new DnsOverTlsSocket_1.default({ dnsOverTlsConnection: server.dnsOverTlsConnection }, requestSession);
    unblocked_agent_testing_1.Helpers.onClose(() => socket.close());
    return socket;
}
function pendingQueries(socket) {
    return socket.pending.size;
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
    const sentQuery = new Promise(resolve => {
        server.onQuery = name => {
            if (name === 'unanswered-once.test')
                resolve();
        };
    });
    const lookup = socket.lookupARecords('unanswered-once.test');
    await sentQuery;
    server.onQuery = () => null;
    // the resolver ends the connection while the query is in flight (eof), so it's sent again
    for (const connection of server.connections)
        connection.end();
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
//# sourceMappingURL=DnsOverTlsSocket.test.js.map