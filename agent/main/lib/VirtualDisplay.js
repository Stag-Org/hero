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
exports.xvfbPackages = exports.displayModes = void 0;
const child_process_1 = require("child_process");
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const env_1 = __importDefault(require("../env"));
const { log } = (0, Logger_1.default)(module);
exports.displayModes = ['headless', 'headed', 'virtual'];
// The packages that provide Xvfb on common Linux distributions
exports.xvfbPackages = [
    'Debian/Ubuntu: apt-get install xvfb',
    'Fedora/RHEL/Amazon Linux: dnf install xorg-x11-server-Xvfb',
    'Alpine: apk add xvfb',
    'Arch: pacman -S xorg-server-xvfb',
];
/**
 * An Xvfb display that headed Chrome draws on when no real display exists (displayMode "virtual").
 *
 * One display serves every browser in this process. It starts when the first browser needs it and
 * stops when the last one releases it. Its screen is sized to fit the largest screen Hero emulates.
 */
class VirtualDisplay {
    get pid() {
        return this.process?.pid;
    }
    constructor() {
        this.users = 0;
        this.killProcess = () => {
            ShutdownHandler_1.default.unregister(this.killProcess);
            try {
                this.process?.kill('SIGKILL');
            }
            catch {
                // already gone
            }
            this.process = undefined;
        };
        [this.width, this.height] = env_1.default.virtualDisplaySize;
    }
    async start() {
        if (this.stopPromise)
            await this.stopPromise;
        if (this.startPromise)
            return this.startPromise.promise;
        const startPromise = new Resolvable_1.default();
        this.startPromise = startPromise;
        try {
            await VirtualDisplay.assertSupported();
            const xvfb = await VirtualDisplay.findXvfb();
            // assertSupported() above already threw if Xvfb is missing
            if (!xvfb)
                throw new Error('Xvfb is not installed');
            // -displayfd: Xvfb picks a free display number and writes it to fd 3 once clients can connect
            const child = (0, child_process_1.spawn)(xvfb, [
                '-displayfd',
                '3',
                '-screen',
                '0',
                `${this.width}x${this.height}x24`,
                '-nolisten',
                'tcp',
                '-noreset',
            ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe'], detached: false });
            this.process = child;
            // Node cannot await shutdown callbacks in the exit event. Keep this fallback
            // until the child itself closes, including while a normal stop is in flight.
            const stopOnExit = () => {
                if (child.pid && child.exitCode === null && child.signalCode === null) {
                    try {
                        child.kill('SIGKILL');
                    }
                    catch {
                        // The display already exited.
                    }
                }
            };
            process.once('exit', stopOnExit);
            child.once('close', () => process.off('exit', stopOnExit));
            const stderr = [];
            child.stderr.on('data', chunk => stderr.push(chunk.toString()));
            let displayNumber = '';
            // stdio[3] is the pipe opened above
            child.stdio[3].on('data', chunk => {
                displayNumber += chunk.toString();
                if (displayNumber.includes('\n'))
                    startPromise.resolve(`:${displayNumber.trim()}`);
            });
            child.once('error', error => startPromise.reject(error, true));
            child.once('exit', (code, signal) => {
                const wasReady = startPromise.isResolved;
                startPromise.reject(new Error(`Xvfb exited before its display was ready (code ${code}, signal ${signal}).\n${stderr.join('')}`), true);
                if (this.process !== child)
                    return;
                // exited on its own: the next browser that needs a display starts a new one
                this.process = undefined;
                this.startPromise = undefined;
                ShutdownHandler_1.default.unregister(this.killProcess);
                if (wasReady && this.users > 0) {
                    log.warn('VirtualDisplay.Exited', { code, signal, sessionId: null });
                }
            });
            ShutdownHandler_1.default.register(this.killProcess);
            const timeout = setTimeout(() => startPromise.reject(new Error('Xvfb did not start within 10 seconds'), true), 10e3).unref();
            const display = await startPromise.promise;
            this.display = display;
            clearTimeout(timeout);
            log.info('VirtualDisplay.Started', {
                display: this.display,
                size: `${this.width}x${this.height}`,
                pid: child.pid,
                sessionId: null,
            });
            return display;
        }
        catch (error) {
            startPromise.reject(error, true);
            this.startPromise = undefined;
            this.killProcess();
            throw error;
        }
    }
    async stop() {
        if (!this.process) {
            this.startPromise = undefined;
            return;
        }
        const child = this.process;
        ShutdownHandler_1.default.unregister(this.killProcess);
        this.stopPromise = new Promise(resolve => {
            if (child.exitCode !== null || child.signalCode !== null)
                return resolve();
            child.once('exit', () => resolve());
            child.kill('SIGTERM');
            setTimeout(() => {
                if (child.exitCode === null && child.signalCode === null)
                    child.kill('SIGKILL');
            }, 2e3).unref();
        });
        this.process = undefined;
        this.startPromise = undefined;
        await this.stopPromise;
        this.stopPromise = undefined;
        log.info('VirtualDisplay.Stopped', { display: this.display, sessionId: null });
        this.display = undefined;
    }
    /** The display this process runs, while one runs. */
    static get current() {
        return this.instance?.process ? this.instance : undefined;
    }
    static async acquire() {
        const instance = (this.instance ??= new VirtualDisplay());
        instance.users += 1;
        try {
            await instance.start();
        }
        catch (error) {
            instance.users -= 1;
            throw error;
        }
        return instance;
    }
    static async release(display) {
        if (!display || display.users === 0)
            return;
        display.users -= 1;
        if (display.users === 0)
            await display.stop();
    }
    /** Throws with install instructions when virtual mode can't run on this host. */
    static async assertSupported() {
        if (process.platform !== 'linux') {
            throw new Error(`displayMode "virtual" needs Linux (Xvfb). On ${process.platform}, use "headed" to show Chrome, or "headless".`);
        }
        if (!(await this.findXvfb())) {
            throw new Error(`displayMode "virtual" needs Xvfb, which is not installed (no "Xvfb" in PATH). Install it with:\n  ${exports.xvfbPackages.join('\n  ')}`);
        }
    }
    static async findXvfb() {
        for (const dir of (process.env.PATH ?? '').split(Path.delimiter)) {
            if (!dir)
                continue;
            const candidate = Path.join(dir, 'Xvfb');
            try {
                if (!(await Fs.promises.stat(candidate)).isFile())
                    continue;
                await Fs.promises.access(candidate, Fs.constants.X_OK);
                return candidate;
            }
            catch {
                // keep looking
            }
        }
        return null;
    }
}
exports.default = VirtualDisplay;
//# sourceMappingURL=VirtualDisplay.js.map