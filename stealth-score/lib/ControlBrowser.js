"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const child_process_1 = require("child_process");
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const CdpPipe_1 = require("./CdpPipe");
/**
 * The control: the same Chrome binary Hero uses, started the way a person starts it. No automation flags, no
 * DevTools connection, a fresh profile and the page as its only argument. Its results show what any browser
 * gets on this machine (for example SwiftShader graphics on a runner without a GPU), so those aren't blamed on
 * Hero.
 *
 * It runs with a window, except on Linux without a display (CI runs the suite under Xvfb, so it has one).
 *
 * Pages that need clicks (DoubleAgent's) are driven over --remote-debugging-pipe with the Page, DOM and Input
 * domains only: nothing is evaluated in the page and Runtime is never enabled.
 */
class ControlBrowser {
    constructor(executablePath) {
        this.executablePath = executablePath;
        this.isHeadless = process.platform === 'linux' && !process.env.DISPLAY;
    }
    get mode() {
        if (this.isHeadless)
            return 'headless (no DISPLAY)';
        return process.env.DISPLAY ? `headed on ${process.env.DISPLAY}` : 'headed';
    }
    async open(url) {
        await this.launch([url], false);
    }
    /**
     * Starts Chrome with a DevTools pipe and no page argument. extraArgs: only what a test page needs to load (eg,
     * --ignore-certificate-errors-spki-list for a self-signed test certificate).
     */
    async openForDriving(extraArgs = []) {
        await this.launch(['--remote-debugging-pipe', ...extraArgs], true);
        const [, , , pipeWrite, pipeRead] = this.process.stdio;
        return new CdpPipe_1.default(pipeWrite, pipeRead);
    }
    async close() {
        if (!this.process)
            return;
        if (this.process.exitCode === null && this.process.signalCode === null) {
            try {
                // the whole process group: Chrome's renderer and GPU processes too
                process.kill(-this.process.pid, 'SIGTERM');
            }
            catch {
                this.process.kill('SIGTERM');
            }
            const timeout = new Promise(resolve => setTimeout(() => resolve('timeout'), 5e3).unref());
            if ((await Promise.race([this.exited, timeout])) === 'timeout') {
                try {
                    process.kill(-this.process.pid, 'SIGKILL');
                }
                catch {
                    this.process.kill('SIGKILL');
                }
                await this.exited;
            }
        }
        this.process = null;
        await Fs.promises
            .rm(this.userDataDir, { recursive: true, force: true, maxRetries: 3 })
            .catch(() => null);
    }
    async launch(extraArgs, withPipe) {
        this.userDataDir = await Fs.promises.mkdtemp(Path.join(Os.tmpdir(), 'hero-stealth-score-control-'));
        const args = [
            `--user-data-dir=${this.userDataDir}`,
            '--no-first-run',
            '--no-default-browser-check',
        ];
        if (this.isHeadless)
            args.push('--headless=new');
        // Chrome refuses to start as root without it (local container runs); Hero adds the same flag then
        if (process.getuid?.() === 0)
            args.push('--no-sandbox');
        args.push(...extraArgs);
        const env = { ...process.env };
        // Chrome on Linux reads proxy variables; the control goes direct, like Hero's own upstream
        for (const name of [
            'http_proxy',
            'https_proxy',
            'HTTP_PROXY',
            'HTTPS_PROXY',
            'all_proxy',
            'ALL_PROXY',
        ]) {
            delete env[name];
        }
        this.process = (0, child_process_1.spawn)(this.executablePath, args, {
            env,
            // --remote-debugging-pipe: Chrome reads commands on fd 3 and writes on fd 4
            stdio: withPipe ? ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] : 'ignore',
            detached: true,
        });
        this.exited = new Promise(resolve => {
            this.process.once('exit', () => resolve());
            this.process.once('error', () => resolve());
        });
    }
}
exports.default = ControlBrowser;
//# sourceMappingURL=ControlBrowser.js.map