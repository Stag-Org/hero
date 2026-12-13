import { ChildProcess, spawn } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';

/**
 * The control: the same Chrome binary Hero uses, started the way a person starts it. No automation flags, no
 * DevTools connection, a fresh profile and the page as its only argument. Its results show what any browser
 * gets on this machine (for example SwiftShader graphics on a runner without a GPU), so those aren't blamed on
 * Hero.
 *
 * It runs with a window, except on Linux without a display (CI runs the suite under Xvfb, so it has one).
 */
export default class ControlBrowser {
  public readonly isHeadless = process.platform === 'linux' && !process.env.DISPLAY;

  private process: ChildProcess;
  private userDataDir: string;
  private exited: Promise<void>;

  constructor(private readonly executablePath: string) {}

  public get mode(): string {
    if (this.isHeadless) return 'headless (no DISPLAY)';
    return process.env.DISPLAY ? `headed on ${process.env.DISPLAY}` : 'headed';
  }

  public async open(url: string): Promise<void> {
    this.userDataDir = await Fs.promises.mkdtemp(
      Path.join(Os.tmpdir(), 'hero-bot-detection-control-'),
    );
    const args = [
      `--user-data-dir=${this.userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
    ];
    if (this.isHeadless) args.push('--headless=new');
    // Chrome refuses to start as root without it (local container runs); Hero adds the same flag then
    if (process.getuid?.() === 0) args.push('--no-sandbox');
    args.push(url);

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

    this.process = spawn(this.executablePath, args, { env, stdio: 'ignore', detached: true });
    this.exited = new Promise(resolve => {
      this.process.once('exit', () => resolve());
      this.process.once('error', () => resolve());
    });
  }

  public async close(): Promise<void> {
    if (!this.process) return;
    if (this.process.exitCode === null && this.process.signalCode === null) {
      try {
        // the whole process group: Chrome's renderer and GPU processes too
        process.kill(-this.process.pid, 'SIGTERM');
      } catch {
        this.process.kill('SIGTERM');
      }
      const timeout = new Promise<'timeout'>(resolve =>
        setTimeout(() => resolve('timeout'), 5e3).unref(),
      );
      if ((await Promise.race([this.exited, timeout])) === 'timeout') {
        try {
          process.kill(-this.process.pid, 'SIGKILL');
        } catch {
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
}
