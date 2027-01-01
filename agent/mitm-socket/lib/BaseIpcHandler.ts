import { ChildProcess, spawn } from 'child_process';
import * as os from 'os';
import Log from '@stag-org/commons/lib/Logger';
import * as net from 'net';
import { Readable } from 'stream';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import { bindFunctions } from '@stag-org/commons/lib/utils';
import { createIpcSocketPath } from '@stag-org/commons/lib/IpcUtils';
import { nanoid } from 'nanoid';
import * as Fs from 'fs';
import * as Path from 'path';

const ext = os.platform() === 'win32' ? '.exe' : '';
const libPath = Path.join(
  __dirname,
  `/../dist/${os.platform()}-${os.arch()}`,
  `connect${ext}`,
).replace('app.asar', 'app.asar.unpacked');

const distExists = Fs.existsSync(libPath);

const { log } = Log(module);

let hasInitializedStore = false;
export default abstract class BaseIpcHandler {
  public isClosing = false;
  public get waitForConnected(): Promise<void> {
    if (this.isExited || this.isClosing)
      return Promise.reject(new Error('Socket worker has exited'));
    return this.waitForConnect.promise;
  }

  public get pid(): number | undefined {
    return this.child?.pid;
  }

  protected abstract logger: IBoundLog;
  protected options: IGoIpcOpts;

  private waitForConnect = new Resolvable<void>(30e3, 'Timed out waiting for the socket worker');
  private child?: ChildProcess;
  private readonly ipcServer = new net.Server();
  private ipcSocket?: net.Socket;
  private isExited = false;

  // raw bytes of the line still being read: decoding a chunk on its own would break a UTF-8
  // character split across two reads (#200)
  private readonly pendingChunks: Buffer[] = [];

  private readonly handlerName: string;

  protected constructor(options: Partial<IGoIpcOpts>) {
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

    bindFunctions(this);

    const ipcSocketPath = this.options.ipcSocketPath as string; // set by getDefaultOptions
    this.ipcServer.once('connection', this.onIpcConnection);
    this.ipcServer.on('error', this.onError);
    this.waitForConnect.promise.catch(this.onError);
    // Let the subclass finish initialization before reporting startup errors.
    queueMicrotask(() => {
      if (this.isClosing || this.isExited) return;
      try {
        this.ipcServer.listen(ipcSocketPath, () => {
          try {
            this.spawnChild();
          } catch (error) {
            this.onError(error as Error);
          }
        });
      } catch (error) {
        this.onError(error as Error);
      }
    });
  }

  public close(): void {
    if (this.isClosing) return;
    const parentLogId = this.logger.info(`${this.handlerName}.Closing`);
    this.isClosing = true;
    this.waitForConnect.reject(new CanceledPromiseError('Canceling ipc connect'), true);

    if (this.child) {
      try {
        // fix for node 13 throwing errors on closed sockets
        this.child.stdin?.on('error', () => {
          // catch
        });
        // NOTE: windows writes to stdin
        // MUST SEND SIGNALS BEFORE DISABLING PIPE!!
        this.child.send('disconnect');
      } catch {
        // don't log epipes
      }

      try {
        this.child.stdio.forEach(io => io?.destroy());
      } catch {}
      this.child.kill('SIGINT');
      this.child.unref();
    }

    try {
      this.onExit();
    } catch {
      // don't log cleanup issue
    }

    this.logger.stats(`${this.handlerName}.Closed`, {
      parentLogId,
    });
  }

  protected abstract onMessage(message: string): void;
  protected abstract beforeExit(): void;

  protected async sendIpcMessage(message: any): Promise<void> {
    await this.waitForConnect.promise;
    // onIpcConnection sets ipcSocket before it resolves waitForConnect
    const ipcSocket = this.ipcSocket;
    if (this.isClosing || this.isExited || !ipcSocket?.writable)
      throw new Error('Socket worker is unavailable');
    await new Promise<void>((resolve, reject) => {
      ipcSocket.write(`${JSON.stringify(message)}\n`, err => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  private onIpcConnection(socket: net.Socket): void {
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

  private onExit(code?: number | null, signal?: NodeJS.Signals | null): void {
    if (this.isExited) return;
    this.isExited = true;
    this.waitForConnect.reject(
      new Error(`Socket worker exited before connecting (${signal ?? code ?? 'closed'})`),
      true,
    );
    try {
      this.beforeExit();
    } finally {
      // net.Server owns its bound Unix path. Never unlink a path whose bind failed.
      this.ipcServer.unref().close();
      this.ipcSocket?.destroy();
    }
  }

  private onError(error: Error): void {
    if (this.isClosing || this.isExited) return;
    this.waitForConnect.reject(error, true);
    this.logger.error(`${this.handlerName}.onError`, { error });
    this.close();
  }

  private onIpcData(buffer: Buffer): void {
    if (this.isClosing) return;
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
    if (start < buffer.length) this.pendingChunks.push(buffer.subarray(start));
  }

  // a message that fails is logged and skipped, so the messages after it are still handled
  private handleMessage(message: string): void {
    try {
      this.onMessage(message);
    } catch (error) {
      this.logger.error(`${this.handlerName}.onMessageError`, { error });
    }
  }

  private onChildProcessMessage(message: string): void {
    if (this.isClosing) return;
    this.logger.info(`${this.handlerName}.stdout: ${redactUrlPasswords(message)}`);
  }

  private onChildProcessStderr(message: string): void {
    if (this.isClosing) return;
    this.logger.error(`${this.handlerName}.stderr: ${redactUrlPasswords(message)}`);
  }

  private spawnChild(): void {
    if (this.isClosing) return;
    const options = this.options;
    this.child = spawn(libPath, [JSON.stringify(options)], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      cwd: options.storageDir,
    });
    const child = this.child;
    // stdio is 'pipe', so these streams exist
    const stdout = child.stdout as Readable;
    const stderr = child.stderr as Readable;
    child.on('exit', this.onExit);
    child.on('error', this.onError);
    stdout.setEncoding('utf8');
    stderr.setEncoding('utf8');
    stdout.on('data', this.onChildProcessMessage);
    stderr.on('data', this.onChildProcessStderr);
  }

  private getDefaultOptions(options: Partial<IGoIpcOpts>): IGoIpcOpts {
    options.debug ??= log.level === 'stats';
    const mode = options.mode || 'proxy';
    options.mode = mode;

    if (options.ipcSocketPath === undefined) {
      const id = nanoid();
      options.ipcSocketPath = createIpcSocketPath(`ipc-${mode}-${id}`);
    }
    return options as IGoIpcOpts;
  }
}

export interface IGoIpcOpts {
  mode?: 'certs' | 'proxy';
  storageDir?: string;
  userAgent?: string;
  ipcSocketPath?: string;
  clientHelloId?: string;
  tcpTtl?: number;
  tcpWindowSize?: number;
  rejectUnauthorized?: boolean;
  /** Skip verifying an https upstream proxy's certificate. rejectUnauthorized only applies to websites. */
  allowInsecureProxy?: boolean;
  debug?: boolean;
  debugData?: boolean; // include bytes read from client/remote (NOTE: lots of output)
}

// debug output of the connect process includes proxy urls. Never log their passwords.
function redactUrlPasswords(message: string): string {
  return message.replace(/([a-z][\w+.-]*:\/\/[^:/\s"'@]*:)[^@\s"']+@/gi, '$1redacted@');
}
