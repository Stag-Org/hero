"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const dnsPacket = require("dns-packet");
const tls = require("tls");
/**
 * A local DNS-over-TLS resolver, so tests don't depend on public resolvers (#119).
 *
 * It answers every query with 127.0.0.1, except:
 * - names starting with "several.": three A records (127.0.0.1, 127.0.0.2, 127.0.0.3)
 * - names starting with "nxdomain.": NXDOMAIN, no records
 * - names starting with "never.": no answer
 * - names starting with "unanswered-once.": no answer to the first query
 * - names starting with "reset-once.": the first query resets the TCP connection
 * - names starting with "end-always.": every query ends the connection
 */
class LocalDnsOverTlsServer {
    constructor() {
        this.connections = [];
        this.queriesByName = new Map();
        this.tcpConnections = [];
        this.onQuery = () => null;
    }
    get dnsOverTlsConnection() {
        return { host: '127.0.0.1', port: this.port, servername: 'localhost' };
    }
    close() {
        for (const connection of this.connections)
            connection.destroy();
        return new Promise(resolve => this.server.close(() => resolve()));
    }
    async listen() {
        this.server = tls.createServer(unblocked_agent_testing_1.Helpers.sslCerts(), socket => this.onConnection(socket));
        this.server.on('connection', tcpConnection => this.tcpConnections.push(tcpConnection));
        await new Promise(resolve => this.server.listen(0, '127.0.0.1', resolve));
        this.port = this.server.address().port;
    }
    onConnection(socket) {
        this.connections.push(socket);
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
                const count = (this.queriesByName.get(name) ?? 0) + 1;
                this.queriesByName.set(name, count);
                this.onQuery(name);
                if (name.startsWith('reset-once.') && count === 1) {
                    this.tcpConnections.find(x => x.remotePort === socket.remotePort)?.resetAndDestroy();
                    return;
                }
                if (name.startsWith('end-always.')) {
                    socket.end();
                    return;
                }
                if (name.startsWith('never.'))
                    continue;
                if (name.startsWith('unanswered-once.') && count === 1)
                    continue;
                socket.write(this.createResponse(query, name));
            }
        });
    }
    createResponse(query, name) {
        let answers = [{ type: 'A', name, ttl: 60, data: '127.0.0.1' }];
        if (name.startsWith('several.')) {
            answers = ['127.0.0.1', '127.0.0.2', '127.0.0.3'].map(data => ({
                type: 'A',
                name,
                ttl: 60,
                data,
            }));
        }
        if (name.startsWith('nxdomain.'))
            answers = [];
        return dnsPacket.streamEncode({
            id: query.id,
            type: 'response',
            // rcode 3 is NXDOMAIN
            flags: dnsPacket.RECURSION_DESIRED | (name.startsWith('nxdomain.') ? 3 : 0),
            questions: query.questions,
            answers,
        });
    }
    static async start() {
        const server = new LocalDnsOverTlsServer();
        await server.listen();
        unblocked_agent_testing_1.Helpers.onClose(() => server.close(), true);
        return server;
    }
}
exports.default = LocalDnsOverTlsServer;
//# sourceMappingURL=LocalDnsOverTlsServer.js.map