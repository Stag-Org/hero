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
        this.hasListenResult = false;
        this.options = options;
        this.secureConnectionListener = secureConnectionListener;
    }
    // Starts listening on the port. The callback gets an error if the server can't listen (such as EADDRINUSE).
    listen(port, callback) {
        this.port = port;
        this.listenCallback = callback;
        this.child = (0, child_process_1.fork)(`${__dirname}/child`, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
        this.child.on('error', err => {
            console.log('ERROR from tls child process', err);
            if (this.hasListenResult)
                this.emitError(err);
            else
                this.finishListen(err);
        });
        this.child.once('exit', (code, signal) => {
            this.finishListen(new Error(`The tls child process ended (${code ?? signal}) before listening`));
        });
        this.child.on('message', this.handleChildMessage.bind(this));
        this.child.send({
            start: { ...this.options, port },
        });
    }
    close() {
        this.child?.kill('SIGKILL');
    }
    handleChildMessage(message) {
        try {
            this.handleMessage(message);
        }
        catch (err) {
            console.log('ERROR handling a message from the tls child process', err);
        }
    }
    handleMessage(message) {
        if (message.started) {
            this.finishListen();
            return;
        }
        if (message.error) {
            if (this.hasListenResult)
                this.emitError(message.error);
            else
                this.finishListen(Object.assign(new Error(message.error), { code: message.code }));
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
            this.secureConnectionListener(req, res).catch(err => {
                console.log('ERROR answering %s', String(request.url).replace(/\n|\r/g, ''), err);
                if (!res.finished)
                    res.writeHead(500).end();
            });
        }
    }
    // Calls the listen callback once: when the child listens, or with the first error before it does.
    finishListen(error) {
        if (this.hasListenResult)
            return;
        this.hasListenResult = true;
        const callback = this.listenCallback;
        this.listenCallback = null;
        if (error) {
            // nothing listens: stop the child
            this.child?.kill('SIGKILL');
            if (!callback)
                this.emitError(error);
        }
        callback?.(error);
    }
    emitError(error) {
        console.log(`ERROR: ${error}`);
        // an 'error' event without a listener would throw
        if (this.listenerCount('error'))
            this.emit('error', error);
    }
    static createServer(options, secureConnectionListener) {
        return new TlsServer(options, secureConnectionListener);
    }
}
exports.default = TlsServer;
//# sourceMappingURL=index.js.map