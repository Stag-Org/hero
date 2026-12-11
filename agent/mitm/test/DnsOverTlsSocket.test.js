"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_testing_1 = require("@ulixee/unblocked-agent-testing");
const dnsPacket = require("dns-packet");
const tls = require("tls");
const RequestSession_1 = require("../handlers/RequestSession");
const DnsOverTlsSocket_1 = require("../lib/DnsOverTlsSocket");
// A local DNS-over-TLS resolver, so these tests don't depend on public resolvers.
// It answers every query, except names starting with "never." and the first query for names
// starting with "unanswered-once.".
let server;
let port;
const connections = [];
const queriesByName = new Map();
let onQuery = () => null;
let requestSession;
beforeAll(async () => {
    server = tls.createServer(unblocked_agent_testing_1.Helpers.sslCerts(), socket => {
        connections.push(socket);
        socket.on('error', () => null);
        let buffer = Buffer.alloc(0);
        socket.on('data', data => {
            buffer = Buffer.concat([buffer, data]);
            while (buffer.byteLength > 2) {
                const length = buffer.readUInt16BE(0);
                if (buffer.byteLength < length + 2)
                    break;
                const query = dnsPacket.streamDecode(buffer.subarray(0, length + 2));
                buffer = buffer.subarray(length + 2);
                const name = query.questions[0].name;
                queriesByName.set(name, (queriesByName.get(name) ?? 0) + 1);
                onQuery(name);
                if (name.startsWith('never.'))
                    continue;
                if (name.startsWith('unanswered-once.') && queriesByName.get(name) === 1)
                    continue;
                socket.write(dnsPacket.streamEncode({
                    id: query.id,
                    type: 'response',
                    flags: dnsPacket.RECURSION_DESIRED,
                    questions: query.questions,
                    answers: [{ type: 'A', name, ttl: 60, data: '127.0.0.1' }],
                }));
            }
        });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
    unblocked_agent_testing_1.Helpers.onClose(() => {
        for (const connection of connections)
            connection.destroy();
        return new Promise(resolve => server.close(resolve));
    }, true);
    requestSession = new RequestSession_1.default('DnsOverTlsSocket.test', {}, unblocked_agent_testing_1.TestLogger.forTest(module));
    unblocked_agent_testing_1.Helpers.onClose(() => requestSession.close(), true);
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
function createDnsSocket() {
    const socket = new DnsOverTlsSocket_1.default({ dnsOverTlsConnection: { host: '127.0.0.1', port, servername: 'localhost' } }, requestSession);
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
test('should re-send unanswered queries once when the resolver closes the connection', async () => {
    const socket = createDnsSocket();
    await socket.lookupARecords('first.test');
    const sentQuery = new Promise(resolve => {
        onQuery = name => {
            if (name === 'unanswered-once.test')
                resolve();
        };
    });
    const lookup = socket.lookupARecords('unanswered-once.test');
    await sentQuery;
    onQuery = () => null;
    // the resolver ends the connection while the query is in flight (eof), so it's sent again
    for (const connection of connections)
        connection.end();
    const response = await lookup;
    expect(response.answers).toHaveLength(1);
    expect(queriesByName.get('unanswered-once.test')).toBe(2);
    expect(pendingQueries(socket)).toBe(0);
});
test('should forget queries that time out', async () => {
    const socket = createDnsSocket();
    await expect(socket.lookupARecords('never.test')).rejects.toThrow('Timeout');
    expect(pendingQueries(socket)).toBe(0);
    expect((await socket.lookupARecords('after-timeout.test')).answers).toHaveLength(1);
}, 10e3);
//# sourceMappingURL=DnsOverTlsSocket.test.js.map