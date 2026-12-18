"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("@stag-org/commons/lib/SourceMapSupport");
const https = require("https");
const net = require("net");
const ShutdownHandler_1 = require("@stag-org/commons/lib/ShutdownHandler");
let connectionCount = 0;
const activeConnections = new Map();
// the ClientHello handshake message of each open connection, by "address:port" of the client
const clientHellosByRemote = new Map();
let frontServer;
let childServer;
let isShuttingDown = false;
const tlsRecordTypeHandshake = 0x16;
const millisToWaitForClientHello = 10e3;
process.on('disconnect', () => {
    shutdown('parent disconnect');
    process.exit(0);
});
process.on('message', (message) => {
    if (message.start) {
        const options = message.start;
        if (options.key)
            options.key = Buffer.from(options.key);
        if (options.cert)
            options.cert = Buffer.from(options.cert);
        start(options);
    }
    else if (message.response) {
        const { response } = message;
        const connection = activeConnections.get(response.connectionId);
        if (!connection) {
            process.send({ error: `ConnectionId could not be found: ${response.connectionId}` });
            return;
        }
        activeConnections.delete(response.connectionId);
        if (response.headers)
            connection.res.writeHead(200, response.headers);
        connection.res.end(response.body);
    }
});
function start(options) {
    try {
        const port = options.port;
        delete options.port;
        Object.assign(options, { sessionTimeout: 10 });
        childServer = https.createServer(options, onConnection);
        childServer.on('error', err => {
            process.send({ error: err.message });
            console.log(err);
        });
        // Connections arrive here first: the ClientHello is read off the socket as sent, then the socket (with those bytes
        // put back) goes to the https server.
        frontServer = net.createServer(socket => readClientHello(socket));
        frontServer.on('error', err => {
            process.send({ error: err.message });
            console.log(err);
        });
        frontServer.listen(port, () => {
            process.send({ started: true });
        });
        ShutdownHandler_1.default.register(() => shutdown('shutdown handler'));
    }
    catch (err) {
        console.log(err);
    }
}
function readClientHello(socket) {
    let received = Buffer.alloc(0);
    const remote = `${socket.remoteAddress}:${socket.remotePort}`;
    const handOver = () => {
        clearTimeout(timeout);
        socket.removeListener('data', onData);
        socket.pause();
        socket.unshift(received);
        childServer.emit('connection', socket);
    };
    const onData = (data) => {
        received = Buffer.concat([received, data]);
        if (received[0] !== tlsRecordTypeHandshake)
            return handOver();
        const handshake = getHandshakeMessage(received);
        if (handshake === undefined)
            return;
        if (handshake)
            clientHellosByRemote.set(remote, handshake);
        handOver();
    };
    const timeout = setTimeout(handOver, millisToWaitForClientHello);
    socket.on('data', onData);
    socket.once('close', () => {
        clearTimeout(timeout);
        clientHellosByRemote.delete(remote);
    });
    socket.on('error', () => null);
}
/**
 * The first handshake message in these TLS records (5-byte header, then the fragment), or undefined if more bytes are
 * needed. A ClientHello can span records, so their fragments are joined. Null if the records aren't a handshake.
 */
function getHandshakeMessage(records) {
    const fragments = [];
    let offset = 0;
    while (offset + 5 <= records.length) {
        if (records[offset] !== tlsRecordTypeHandshake)
            return null;
        const length = records.readUInt16BE(offset + 3);
        if (offset + 5 + length > records.length)
            return undefined;
        fragments.push(records.subarray(offset + 5, offset + 5 + length));
        offset += 5 + length;
        const handshake = Buffer.concat(fragments);
        if (handshake.length >= 4) {
            const messageLength = 4 + handshake.readUIntBE(1, 3);
            if (handshake.length >= messageLength)
                return handshake.subarray(0, messageLength);
        }
    }
    return undefined;
}
function shutdown(reason) {
    if (isShuttingDown)
        return;
    isShuttingDown = true;
    if (reason)
        console.log(`TLS child shutdown: ${reason}`);
    if (frontServer)
        frontServer.unref().close();
    if (childServer)
        childServer.unref().close();
    for (const connection of activeConnections.values()) {
        console.log('Force closing active connection during shutdown.');
        connection.res.end('Server shutting down');
        connection.req.destroy();
    }
}
async function onConnection(req, res) {
    res.socket.setKeepAlive(false);
    if (req.url === '/favicon.ico') {
        res.writeHead(404).end();
        return;
    }
    const connectionId = (connectionCount += 1); // eslint-disable-line no-multi-assign
    activeConnections.set(connectionId, { req, res });
    try {
        const { remoteAddress, remotePort } = req.socket;
        const secureSocket = req.socket;
        const clientHello = clientHellosByRemote.get(`${remoteAddress}:${remotePort}`);
        const request = {
            connectionId,
            connection: {
                remoteAddress,
                remotePort,
            },
            socket: {
                remoteAddress,
                remotePort,
            },
            url: req.url,
            method: req.method,
            headers: req.headers,
            rawHeaders: req.rawHeaders,
            alpnProtocol: secureSocket.alpnProtocol,
            clientHelloHex: clientHello?.toString('hex'),
            cipherName: secureSocket.getCipher()?.name,
            tlsProtocol: secureSocket.getProtocol(),
        };
        process.send({ request });
    }
    catch (err) {
        process.send({ error: 'Error servicing request' });
        console.log('Error servicing request', err);
    }
}
//# sourceMappingURL=child.js.map