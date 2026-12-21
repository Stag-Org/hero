"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const events_1 = require("events");
const child_process_1 = require("child_process");
const config_1 = require("@double-agent/config");
const ServerResponse_1 = require("./lib/ServerResponse");
const IncomingMessage_1 = require("./lib/IncomingMessage");
const parseClientHello_1 = require("./lib/parseClientHello");
/**
 * An https server that hands each request to the listener with the ClientHello of the connection it came over. A child
 * process runs the server: it reads each connection's ClientHello bytes before TLS starts, and sends them with the
 * request.
 */
class TlsServer extends events_1.EventEmitter {
    constructor(options, secureConnectionListener) {
        super();
        this.options = options;
        this.secureConnectionListener = secureConnectionListener;
    }
    listen(port, callback) {
        this.port = port;
        this.listenCallback = callback;
        this.child = (0, child_process_1.fork)(`${__dirname}/child`, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
        this.child.on('error', err => {
            console.log('ERROR from tls child process', err);
            this.emit('error', err);
        });
        this.child.on('message', this.handleChildMessage.bind(this));
        this.child.send({
            start: { ...this.options, port },
        });
    }
    close() {
        this.child.kill('SIGKILL');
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
        if (message.request) {
            const { clientHelloHex, ...request } = message.request;
            if (config_1.default.collect.tlsPrintRaw)
                console.log('\n------ClientHello------\n%s\n', clientHelloHex);
            let clientHello;
            try {
                if (clientHelloHex)
                    clientHello = (0, parseClientHello_1.default)(Buffer.from(clientHelloHex, 'hex'));
                else
                    this.emitError(`No ClientHello was read for ${request.url}`);
            }
            catch (err) {
                this.emitError(`Couldn't read the ClientHello for ${request.url}: ${err.message}`);
            }
            const req = new IncomingMessage_1.default({ ...request, clientHello });
            const res = new ServerResponse_1.default(this.child, req);
            void this.secureConnectionListener(req, res);
        }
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