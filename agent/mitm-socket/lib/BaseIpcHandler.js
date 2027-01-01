"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const child_process_1 = require("child_process");
const os = __importStar(require("os"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const net = __importStar(require("net"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const utils_1 = require("@stag-org/commons/lib/utils");
const IpcUtils_1 = require("@stag-org/commons/lib/IpcUtils");
const nanoid_1 = require("nanoid");
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const ext = os.platform() === 'win32' ? '.exe' : '';
const libPath = Path.join(__dirname, `/../dist/${os.platform()}-${os.arch()}`, `connect${ext}`).replace('app.asar', 'app.asar.unpacked');
const distExists = Fs.existsSync(libPath);
const { log } = (0, Logger_1.default)(module);
let hasInitializedStore = false;
class BaseIpcHandler {
    get waitForConnected() {
        if (this.isExited || this.isClosing)
            return Promise.reject(new Error('Socket worker has exited'));
        return this.waitForConnect.promise;
    }
    get pid() {
        return this.child?.pid;
    }
    constructor(options) {
        this.isClosing = false;
        this.waitForConnect = new Resolvable_1.default(30e3, 'Timed out waiting for the socket worker');
        this.ipcServer = new net.Server();
        this.isExited = false;
        // raw bytes of the line still being read: decoding a chunk on its own would break a UTF-8
        // character split across two reads (#200)
        this.pendingChunks = [];
        this.options = this.getDefaultOptions(options);
        if (!distExists) {
            throw new Error(`Required files missing! The MitmSocket library was not found at ${libPath}`);
        }
        if (!hasInitializedStore && options.storageDir && !Fs.existsSync(options.storageDir)) {
            hasInitializedStore = true;
            Fs.mkdirSync(options.storageDir, { recursive: true });
        }
        const mode = this.options.mode ?? 'proxy';
        this.handlerName = `${mode[0].toUpperCase() + mode.slice(1)}IpcHandler`;
        (0, utils_1.bindFunctions)(this);
        const ipcSocketPath = this.options.ipcSocketPath; // set by getDefaultOptions
        this.ipcServer.once('connection', this.onIpcConnection);
        this.ipcServer.on('error', this.onError);
        this.waitForConnect.promise.catch(this.onError);
        // Let the subclass finish initialization before reporting startup errors.
        queueMicrotask(() => {
            if (this.isClosing || this.isExited)
                return;
            try {
                this.ipcServer.listen(ipcSocketPath, () => {
                    try {
                        this.spawnChild();
                    }
                    catch (error) {
                        this.onError(error);
                    }
                });
            }
            catch (error) {
                this.onError(error);
            }
        });
    }
    close() {
        if (this.isClosing)
            return;
        const parentLogId = this.logger.info(`${this.handlerName}.Closing`);
        this.isClosing = true;
        this.waitForConnect.reject(new IPendingWaitEvent_1.CanceledPromiseError('Canceling ipc connect'), true);
        if (this.child) {
            try {
                // fix for node 13 throwing errors on closed sockets
                this.child.stdin?.on('error', () => {
                    // catch
                });
                // NOTE: windows writes to stdin
                // MUST SEND SIGNALS BEFORE DISABLING PIPE!!
                this.child.send('disconnect');
            }
            catch {
                // don't log epipes
            }
            try {
                this.child.stdio.forEach(io => io?.destroy());
            }
            catch { }
            this.child.kill('SIGINT');
            this.child.unref();
        }
        try {
            this.onExit();
        }
        catch {
            // don't log cleanup issue
        }
        this.logger.stats(`${this.handlerName}.Closed`, {
            parentLogId,
        });
    }
    async sendIpcMessage(message) {
        await this.waitForConnect.promise;
        // onIpcConnection sets ipcSocket before it resolves waitForConnect
        const ipcSocket = this.ipcSocket;
        if (this.isClosing || this.isExited || !ipcSocket?.writable)
            throw new Error('Socket worker is unavailable');
        await new Promise((resolve, reject) => {
            ipcSocket.write(`${JSON.stringify(message)}\n`, err => {
                if (err)
                    reject(err);
                else
                    resolve();
            });
        });
    }
    onIpcConnection(socket) {
        if (this.isClosing || this.isExited) {
            socket.destroy();
            return;
        }
        this.ipcSocket = socket;
        this.ipcSocket.on('data', this.onIpcData.bind(this));
        this.ipcSocket.on('error', err => {
            // wait a sec to see if we're shutting down
            setImmediate(error => {
                if (!this.isClosing && !this.isExited)
                    this.logger.error(`${this.handlerName}.error`, { error });
            }, err);
        });
        this.waitForConnect.resolve();
    }
    onExit(code, signal) {
        if (this.isExited)
            return;
        this.isExited = true;
        this.waitForConnect.reject(new Error(`Socket worker exited before connecting (${signal ?? code ?? 'closed'})`), true);
        try {
            this.beforeExit();
        }
        finally {
            // net.Server owns its bound Unix path. Never unlink a path whose bind failed.
            this.ipcServer.unref().close();
            this.ipcSocket?.destroy();
        }
    }
    onError(error) {
        if (this.isClosing || this.isExited)
            return;
        this.waitForConnect.reject(error, true);
        this.logger.error(`${this.handlerName}.onError`, { error });
        this.close();
    }
    onIpcData(buffer) {
        if (this.isClosing)
            return;
        let start = 0;
        let end = buffer.indexOf('\n');
        while (end !== -1) {
            const tail = buffer.subarray(start, end);
            const bytes = this.pendingChunks.length ? Buffer.concat([...this.pendingChunks, tail]) : tail;
            this.pendingChunks.length = 0;
            this.handleMessage(bytes.toString('utf8'));
            start = end + 1;
            end = buffer.indexOf('\n', start);
        }
        if (start < buffer.length)
            this.pendingChunks.push(buffer.subarray(start));
    }
    // a message that fails is logged and skipped, so the messages after it are still handled
    handleMessage(message) {
        try {
            this.onMessage(message);
        }
        catch (error) {
            this.logger.error(`${this.handlerName}.onMessageError`, { error });
        }
    }
    onChildProcessMessage(message) {
        if (this.isClosing)
            return;
        this.logger.info(`${this.handlerName}.stdout: ${redactUrlPasswords(message)}`);
    }
    onChildProcessStderr(message) {
        if (this.isClosing)
            return;
        this.logger.error(`${this.handlerName}.stderr: ${redactUrlPasswords(message)}`);
    }
    spawnChild() {
        if (this.isClosing)
            return;
        const options = this.options;
        this.child = (0, child_process_1.spawn)(libPath, [JSON.stringify(options)], {
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true,
            cwd: options.storageDir,
        });
        const child = this.child;
        // stdio is 'pipe', so these streams exist
        const stdout = child.stdout;
        const stderr = child.stderr;
        child.on('exit', this.onExit);
        child.on('error', this.onError);
        stdout.setEncoding('utf8');
        stderr.setEncoding('utf8');
        stdout.on('data', this.onChildProcessMessage);
        stderr.on('data', this.onChildProcessStderr);
    }
    getDefaultOptions(options) {
        options.debug ??= log.level === 'stats';
        const mode = options.mode || 'proxy';
        options.mode = mode;
        if (options.ipcSocketPath === undefined) {
            const id = (0, nanoid_1.nanoid)();
            options.ipcSocketPath = (0, IpcUtils_1.createIpcSocketPath)(`ipc-${mode}-${id}`);
        }
        return options;
    }
}
exports.default = BaseIpcHandler;
// debug output of the connect process includes proxy urls. Never log their passwords.
function redactUrlPasswords(message) {
    return message.replace(/([a-z][\w+.-]*:\/\/[^:/\s"'@]*:)[^@\s"']+@/gi, '$1redacted@');
}
//# sourceMappingURL=BaseIpcHandler.js.map