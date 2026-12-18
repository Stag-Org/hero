"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const events_1 = require("events");
const child_process_1 = require("child_process");
const config_1 = require("@double-agent/config");
const parseTlsRecordFromStderr_1 = require("./lib/parseTlsRecordFromStderr");
const ServerResponse_1 = require("./lib/ServerResponse");
const IncomingMessage_1 = require("./lib/IncomingMessage");
const maxRecentClientHellos = 20;
// The 32-byte client random as hex: OpenSSL prints it as gmt_unix_time and random_bytes
function getClientRandom(clientHello) {
    const { unixTime, randomBytes } = (clientHello.random ?? {});
    if (!unixTime || !randomBytes)
        return undefined;
    return `${String(unixTime).replace(/^0x/i, '')}${randomBytes}`.toLowerCase();
}
class TlsServer extends events_1.EventEmitter {
    constructor(options, secureConnectionListener) {
        super();
        this.openSslOutput = '';
        this.activeRequest = {};
        // ClientHellos read from OpenSSL's trace, newest last. Chrome opens spare connections and can send a request over
        // one whose handshake happened earlier, so a request is matched to its ClientHello by the client random.
        this.recentClientHellos = [];
        this.options = options;
        this.secureConnectionListener = secureConnectionListener;
    }
    listen(port, callback) {
        this.port = port;
        this.listenCallback = callback;
        this.child = (0, child_process_1.fork)(`${__dirname}/child`, [], { stdio: ['ignore', 'inherit', 'pipe', 'ipc'] });
        this.child.stderr.setEncoding('utf8');
        this.child.on('error', err => {
            console.log('ERROR from tls child process', err);
            this.emit('error', err);
        });
        this.child.on('message', this.handleChildMessage.bind(this));
        this.child.stderr.on('data', this.handleOpenSslOutput.bind(this));
        this.child.send({
            start: { ...this.options, port },
        });
    }
    close() {
        this.child.kill('SIGKILL');
    }
    emitRequest() {
        if (!this.activeRequest)
            return;
        if (!this.activeRequest.https)
            return;
        if (!this.activeRequest.clientHello)
            return;
        if (this.activeRequest.isProcessing)
            return;
        this.activeRequest.isProcessing = true;
        const req = new IncomingMessage_1.default({
            ...this.activeRequest.https,
            clientHello: this.activeRequest.clientHello,
        });
        const res = new ServerResponse_1.default(this.child, req);
        void this.secureConnectionListener(req, res);
    }
    handleChildMessage(message) {
        if (message.started) {
            if (this.listenCallback)
                this.listenCallback();
            return;
        }
        if (message.error) {
            this.emitError(message.error);
            return;
        }
        if (message.reset) {
            this.activeRequest = {};
            this.firstClientHelloSinceReset = undefined;
            return;
        }
        if (message.overloaded) {
            this.emit('overloaded');
            return;
        }
        if (message.favicon) {
            return;
        }
        if (message.request) {
            if (this.activeRequest.https) {
                return this.emitError('Found a conflicting https request');
            }
            this.activeRequest.https = message.request;
            this.matchClientHello();
        }
    }
    handleOpenSslOutput(message) {
        if (config_1.default.collect.tlsPrintRaw) {
            console.log('\n------RAW------\n%s\n\n', message);
        }
        this.openSslOutput += message;
        const messages = this.openSslOutput.split('\n\n');
        this.openSslOutput = messages.pop();
        for (const str of messages) {
            if (!str.includes('ClientHello'))
                continue;
            try {
                const record = (0, parseTlsRecordFromStderr_1.default)(str);
                if (record.header.content?.type === 'ClientHello') {
                    this.onClientHello(record.header.content);
                }
            }
            catch (err) {
                this.emitError(err.message);
            }
        }
    }
    onClientHello(clientHello) {
        this.recentClientHellos.push(clientHello);
        if (this.recentClientHellos.length > maxRecentClientHellos)
            this.recentClientHellos.shift();
        this.firstClientHelloSinceReset ??= clientHello;
        this.matchClientHello();
    }
    matchClientHello() {
        const { https } = this.activeRequest;
        if (!https || this.activeRequest.clientHello)
            return;
        if (https.clientRandom) {
            this.activeRequest.clientHello = this.recentClientHellos.find(x => getClientRandom(x) === https.clientRandom);
        }
        else {
            // no client random from the child (no keylog event): the first ClientHello since the last request
            this.activeRequest.clientHello = this.firstClientHelloSinceReset;
        }
        this.emitRequest();
    }
    emitError(message) {
        this.emit('error', message);
        console.log(`ERROR: ${message}`);
    }
    static createServer(options, secureConnectionListener) {
        return new TlsServer(options, secureConnectionListener);
    }
}
exports.default = TlsServer;
//# sourceMappingURL=index.js.map