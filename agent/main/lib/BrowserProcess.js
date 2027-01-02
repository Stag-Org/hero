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
const childProcess = __importStar(require("child_process"));
const readline = __importStar(require("readline"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const Fs = __importStar(require("fs"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const utils_1 = require("@stag-org/commons/lib/utils");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const os_1 = require("os");
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const PipeTransport_1 = require("./PipeTransport");
const env_1 = __importDefault(require("../env"));
const WebsocketTransport_1 = require("./WebsocketTransport");
const { log } = (0, Logger_1.default)(module);
// How long close() lets Chrome exit on its own after Browser.close before killing it. On macOS, Chrome makes a clone
// of its app bundle at each launch (in $TMPDIR/../X/<bundle id>.code_sign_clone) and deletes it when it exits
// normally. A SIGKILL leaves the clone behind, and they pile up by the hundreds.
const gracefulExitTimeoutMs = 5e3;
class BrowserProcess extends eventUtils_1.TypedEventEmitter {
    // Node will not wait for asynchronous shutdown handlers on explicit process.exit().
    static onParentExit() {
        if (ShutdownHandler_1.default.disableSignals)
            return;
        for (const browser of BrowserProcess.running) {
            try {
                if (browser.hasExited() || browser.signalProcessTree())
                    browser.cleanDataDir();
            }
            catch {
                // Do not remove a profile that may still be in use, or skip the next child.
            }
        }
    }
    /**
     * The browser's DevTools WebSocket URL when Chrome listens on a debugging port (useRemoteDebuggingPort).
     */
    get debuggingUrl() {
        return this.remoteDebuggingUrl?.promise;
    }
    constructor(browserEngine, processEnv, temporaryProfile) {
        super();
        this.browserEngine = browserEngine;
        this.processEnv = processEnv;
        this.temporaryProfile = temporaryProfile;
        this.isProcessFunctionalPromise = new Resolvable_1.default(30000, 'Browser transport startup timed out');
        this.launchStderr = [];
        this.launchStdout = [];
        /** Resolves when Chrome exits. */
        this.exited = new Resolvable_1.default();
        this.processKilled = false;
        (0, utils_1.bindFunctions)(this);
        // Never claim an existing directory, including a caller-provided Chrome profile.
        if (temporaryProfile)
            Fs.mkdirSync(temporaryProfile, { mode: 0o700 });
        try {
            this.launchedProcess = this.launch();
        }
        catch (error) {
            this.cleanDataDir();
            throw error;
        }
        if (this.launchedProcess.pid) {
            if (process.platform !== 'win32')
                this.processGroupId = this.launchedProcess.pid;
            if (!BrowserProcess.running.size)
                process.once('exit', BrowserProcess.onParentExit);
            BrowserProcess.running.add(this);
        }
        this.bindProcessEvents();
        if (browserEngine.useRemoteDebuggingPort) {
            this.remoteDebuggingUrl = new Resolvable_1.default(30000, 'Browser endpoint discovery timed out');
            this.transport = new WebsocketTransport_1.WebsocketTransport(this.remoteDebuggingUrl.promise);
        }
        else {
            this.transport = new PipeTransport_1.PipeTransport(this.launchedProcess);
        }
        this.transport.connectedPromise
            .then(() => this.isProcessFunctionalPromise.resolve(true))
            .catch(err => setTimeout(() => this.isProcessFunctionalPromise.reject(err), 1.1e3));
        this.bindCloseHandlers();
    }
    close() {
        // Closing the transport calls close() again (through onCloseFns), so share one shutdown
        this.closePromise ??= this.closeBrowser();
        return this.closePromise;
    }
    async closeBrowser() {
        ShutdownHandler_1.default.unregister(this.close);
        if (!this.isProcessFunctionalPromise.isResolved)
            this.isProcessFunctionalPromise.reject(new Error('Browser startup canceled'), true);
        if (this.remoteDebuggingUrl && !this.remoteDebuggingUrl.isResolved)
            this.remoteDebuggingUrl.reject(new Error('Browser closed'), true);
        if (this.gracefulCloseBrowser()) {
            await this.waitForExit(gracefulExitTimeoutMs);
        }
        await this.killChildProcess();
    }
    bindCloseHandlers() {
        ShutdownHandler_1.default.register(this.close);
        this.transport.onCloseFns.push(this.close);
    }
    launch() {
        const { name, executablePath } = this.browserEngine;
        const launchArguments = [...this.browserEngine.launchArguments];
        log.info(`${name}.LaunchProcess`, { sessionId: null, executablePath, launchArguments });
        let spawnFile = executablePath;
        if (env_1.default.useRosettaChromeOnMac && process.platform === 'darwin' && (0, os_1.arch)() === 'arm64') {
            this.processEnv = { ...(this.processEnv ?? process.env) };
            this.processEnv.ARCHPREFERENCE = 'x86_64';
            spawnFile = 'arch'; // we need to launch through arch to force Chrome to use Rosetta
            launchArguments.unshift(executablePath);
        }
        // Combine all features: Chrome reads only the last of each of these switches
        const listPrefixes = [
            '--disable-features=',
            '--enable-features=',
            '--disable-blink-features=',
            '--enable-blink-features=',
        ];
        const listsByPrefix = new Map();
        const otherArgs = [];
        for (const arg of launchArguments) {
            const prefix = listPrefixes.find(x => arg.startsWith(x));
            if (!prefix) {
                otherArgs.push(arg);
                continue;
            }
            let list = listsByPrefix.get(prefix);
            if (!list) {
                list = new Set();
                listsByPrefix.set(prefix, list);
            }
            for (const feature of arg.substring(prefix.length).split(',')) {
                if (feature.trim())
                    list.add(feature.trim());
            }
        }
        const result = [...otherArgs];
        for (const prefix of listPrefixes) {
            const list = listsByPrefix.get(prefix);
            if (list?.size)
                result.push(`${prefix}${[...list].join(',')}`);
        }
        const child = childProcess.spawn(spawnFile, result, {
            // On non-windows platforms, `detached: true` makes child process a
            // leader of a new process group, making it possible to kill child
            // process tree with `.kill(-pid)` command. @see
            // https://nodejs.org/api/child_process.html#child_process_options_detached
            detached: process.platform !== 'win32',
            env: this.processEnv,
            stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'],
        });
        child.on('error', e => {
            if (!this.isProcessFunctionalPromise.isResolved) {
                this.isProcessFunctionalPromise.reject(new Error(`Failed to launch browser: ${e}`));
            }
        });
        return child;
    }
    bindProcessEvents() {
        if (!this.launchedProcess.pid)
            return;
        const { stdout, stderr } = this.launchedProcess;
        // spawned with stdio 'pipe', so both exist
        if (!stdout || !stderr)
            return;
        const name = this.browserEngine.name;
        readline.createInterface({ input: stdout }).on('line', line => {
            if (!line)
                return;
            this.launchStdout.push(line);
            if (this.launchStdout.length > 100)
                this.launchStdout = this.launchStdout.slice(-100);
            log.stats(`${name}.stdout`, { message: line, sessionId: null });
        });
        readline.createInterface({ input: stderr }).on('line', line => {
            if (!line)
                return;
            if (this.remoteDebuggingUrl?.isResolved === false) {
                const match = line.match(/DevTools listening on (.*)/);
                if (match) {
                    this.remoteDebuggingUrl.resolve(match[1].trim());
                }
            }
            this.launchStderr.push(line);
            // don't grow in perpetuity!
            if (this.launchStderr.length > 100) {
                this.launchStderr = this.launchStderr.slice(-100);
            }
            log.warn(`${name}.stderr`, { message: line, sessionId: null });
        });
        this.launchedProcess.once('exit', this.onChildProcessExit);
        this.launchedProcess.on('exit', (code, signal) => {
            this.exited.resolve({ code, signal });
        });
    }
    /** Asks Chrome to close. Returns whether the request was sent, so it's worth waiting for Chrome to exit. */
    gracefulCloseBrowser() {
        let sent = false;
        try {
            const isConnected = this.isProcessFunctionalPromise.isResolved &&
                this.isProcessFunctionalPromise.resolved === true;
            if (this.transport && !this.transport.isClosed) {
                if (isConnected) {
                    this.transport.send(JSON.stringify({ method: 'Browser.close', id: -1 }));
                    sent = true;
                }
                this.transport.close();
            }
        }
        catch {
            // this might fail, we want to keep going
        }
        return sent && !this.hasExited();
    }
    hasExited() {
        const { exitCode, signalCode } = this.launchedProcess;
        return this.processKilled || exitCode !== null || signalCode !== null;
    }
    async waitForExit(timeoutMs) {
        if (this.hasExited())
            return;
        let timeout;
        await Promise.race([
            this.exited.promise.then(() => undefined, () => undefined),
            new Promise(resolve => {
                timeout = setTimeout(resolve, timeoutMs);
                timeout.unref();
            }),
        ]);
        clearTimeout(timeout);
        if (!this.hasExited()) {
            log.info(`${this.browserEngine.name}.CloseTimedOut`, { timeoutMs, sessionId: null });
        }
    }
    signalProcessTree() {
        const launchedProcess = this.launchedProcess;
        if (!launchedProcess.pid || this.hasExited())
            return false;
        if (process.platform === 'win32') {
            try {
                childProcess.execSync(`taskkill /pid ${launchedProcess.pid} /T /F`, { stdio: 'pipe' });
            }
            catch (error) {
                const { stderr, stdout, message } = error;
                // taskkill fails when it can't end every process of the tree, even after ending some (#390).
                // Chrome itself may still run: end it the way Node does, and release it below either way.
                log.warn(`${this.browserEngine.name}.KillFailed`, {
                    sessionId: null,
                    pid: launchedProcess.pid,
                    output: String(stderr?.length ? stderr : stdout?.length ? stdout : message).trim(),
                });
                return launchedProcess.kill('SIGKILL');
            }
            return true;
        }
        if (this.processGroupId &&
            this.processGroupId === launchedProcess.pid &&
            this.processGroupId > 1) {
            try {
                // launch() gives our POSIX child a dedicated process group.
                return process.kill(-this.processGroupId, 'SIGKILL');
            }
            catch {
                // If the group is already gone, still try the owned child handle.
            }
        }
        return launchedProcess.kill('SIGKILL');
    }
    async killChildProcess() {
        const launchedProcess = this.launchedProcess;
        if (this.hasExited() || !launchedProcess.pid)
            return;
        try {
            this.signalProcessTree();
        }
        finally {
            // Release the handles even if the forced shutdown request failed (#390).
            // Cleanup belongs to the real exit handler, including after a timeout.
            try {
                launchedProcess.stdio.forEach(io => io?.destroy());
            }
            catch { }
            launchedProcess.unref();
        }
        await this.waitForExit(gracefulExitTimeoutMs);
        if (!this.hasExited())
            throw new Error('Timed out waiting for browser process exit');
    }
    onChildProcessExit(exitCode, signal) {
        if (this.processKilled)
            return;
        this.processKilled = true;
        BrowserProcess.running.delete(this);
        if (!BrowserProcess.running.size)
            process.off('exit', BrowserProcess.onParentExit);
        ShutdownHandler_1.default.unregister(this.close);
        if (!this.isProcessFunctionalPromise.isResolved) {
            this.isProcessFunctionalPromise.reject(new Error(`Browser exited prematurely (${signal ?? 'no signal'})`));
        }
        try {
            const transport = this.transport;
            if (transport) {
                if (!transport.isClosed)
                    transport.close();
                // A child process of Chrome can keep the DevTools pipe open after Chrome exits, so the
                // transport may never see it close. Tell its listeners (the Connection) now, or commands
                // waiting on Chrome, such as the ones Browser.launch() sends, never settle.
                for (const onClose of transport.onCloseFns.splice(0))
                    onClose();
            }
        }
        catch {
            // drown
        }
        // Chrome's helpers inherit its stdout and stderr and can hold them open for seconds after it exits
        try {
            for (const io of this.launchedProcess.stdio)
                io?.destroy();
        }
        catch {
            // already closed
        }
        log.info(`${this.browserEngine.name}.ProcessExited`, { exitCode, signal, sessionId: null });
        this.emit('close');
        this.removeAllListeners();
        this.cleanDataDir();
    }
    cleanDataDir(retries = 3) {
        const datadir = this.temporaryProfile;
        if (!datadir)
            return;
        try {
            if (Fs.existsSync(datadir)) {
                Fs.rmSync(datadir, { recursive: true });
            }
        }
        catch {
            if (retries >= 0) {
                this.cleanDataDir(retries - 1);
            }
        }
    }
}
BrowserProcess.running = new Set();
exports.default = BrowserProcess;
//# sourceMappingURL=BrowserProcess.js.map