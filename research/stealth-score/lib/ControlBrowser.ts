import { ChildProcess, spawn } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { Readable, Writable } from 'stream';
import CdpPipe from './CdpPipe';

/**
 * The control: the same Chrome binary Hero uses, started the way a person starts it. No automation flags, no
 * DevTools connection, a fresh profile and the page as its only argument. Its results show what any browser
 * gets on this machine (for example SwiftShader graphics on a runner without a GPU), so those aren't blamed on
 * Hero.
 *
 * It runs with a window, except on Linux without a display (CI runs the suite under Xvfb, so it has one).
 *
 * Pages that need clicks (DoubleAgent's) are driven over --remote-debugging-pipe with the Page, Network, DOM
 * and Input domains only: nothing is evaluated in the page and Runtime is never enabled.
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
    await this.launch([url], false);
  }

  /**
   * Starts Chrome with a DevTools pipe and no page argument. extraArgs: only what a test page needs to load (eg,
   * --ignore-certificate-errors-spki-list for a self-signed test certificate).
   */
  public async openForDriving(extraArgs: string[] = []): Promise<CdpPipe> {
    await this.launch(['--remote-debugging-pipe', ...extraArgs], true);
    const [, , , pipeWrite, pipeRead] = this.process.stdio;
    return new CdpPipe(pipeWrite as Writable, pipeRead as Readable);
  }

  public async close(): Promise<void> {
    if (!this.process) return;
    if (this.process.pid && this.process.exitCode === null && this.process.signalCode === null) {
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

  private async launch(extraArgs: string[], withPipe: boolean): Promise<void> {
    this.userDataDir = await Fs.promises.mkdtemp(
      Path.join(Os.tmpdir(), 'hero-stealth-score-control-'),
    );
    const args = [
      `--user-data-dir=${this.userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
    ];
    if (this.isHeadless) args.push('--headless=new');
    // Chrome refuses to start as root without it (local container runs); Hero adds the same flag then
    if (process.getuid?.() === 0) args.push('--no-sandbox');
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

    try {
      this.process = spawn(this.executablePath, args, {
        env,
        // --remote-debugging-pipe: Chrome reads commands on fd 3 and writes on fd 4
        stdio: withPipe ? ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] : 'ignore',
        detached: true,
      });
      this.exited = new Promise(resolve => {
        this.process.once('exit', () => resolve());
        this.process.once('error', () => resolve());
      });
      await new Promise<void>((resolve, reject) => {
        this.process.once('spawn', resolve);
        this.process.once('error', reject);
      });
    } catch (error) {
      if (this.process) await this.close();
      else
        await Fs.promises.rm(this.userDataDir, { recursive: true, force: true }).catch(() => null);
      throw error;
    }
  }
}
