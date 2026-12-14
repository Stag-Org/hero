import * as Fs from 'fs';
import * as Http from 'http';
import { AddressInfo } from 'net';
import * as Path from 'path';
import { IDetector, IPatch } from './detectors';

const publicDir = Path.join(__dirname, '..', 'public');

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.json': 'application/json',
};

interface IPendingResult {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/**
 * Serves one detector on its own port, so that each detector sits at the root of its own origin (the
 * rebrowser storage-partitioning frames use absolute paths). The port answers on 127.0.0.1 and on localhost, the
 * two sites that test needs.
 *
 * Every vendored file is served as committed, except for the patches its detector lists. A patch whose text is
 * not found fails the request, so a detector update can't silently drop one.
 *
 * Pages report their own results: the harness script added to each entry page POSTs them to /__harness/results.
 * Reading results this way adds no CDP traffic that could itself be detected.
 */
export default class DetectorServer {
  public port: number;

  private readonly servers: Http.Server[] = [];
  private readonly pending = new Map<string, IPendingResult>();
  private readonly received = new Map<string, any>();

  constructor(
    readonly detector: IDetector,
    private readonly stubs: { chromeStableVersion: string },
  ) {}

  public get origin(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  public entryUrl(runId: string): string {
    const entry = new URL(this.detector.entry, this.origin);
    entry.searchParams.set('harnessRun', runId);
    return entry.href;
  }

  public async start(): Promise<void> {
    const first = await this.listen('127.0.0.1', 0);
    this.port = (first.address() as AddressInfo).port;
    // localhost can resolve to ::1 first; answer there too where the machine has IPv6 loopback
    await this.listen('::1', this.port).catch(() => null);
  }

  public waitForResult<T = any>(runId: string, timeoutMs: number): Promise<T> {
    if (this.received.has(runId)) return Promise.resolve(this.received.get(runId));
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(runId);
        reject(
          new Error(
            `${this.detector.id}: no result from run ${runId} within ${Math.round(timeoutMs / 1000)}s`,
          ),
        );
      }, timeoutMs);
      this.pending.set(runId, { resolve, reject, timer });
    });
  }

  public async close(): Promise<void> {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error(`${this.detector.id}: server closed`));
    }
    this.pending.clear();
    await Promise.all(
      this.servers.map(
        server =>
          new Promise<void>(resolve => {
            server.closeAllConnections();
            server.close(() => resolve());
          }),
      ),
    );
  }

  private listen(host: string, port: number): Promise<Http.Server> {
    const server = Http.createServer((req, res) => this.handle(req, res));
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        this.servers.push(server);
        resolve(server);
      });
    });
  }

  private handle(req: Http.IncomingMessage, res: Http.ServerResponse): void {
    const url = new URL(req.url, this.origin);
    try {
      if (url.pathname === '/__harness/results' && req.method === 'POST') {
        this.receiveResult(url, req, res);
        return;
      }
      if (url.pathname === '/__harness/report.js') {
        this.send(res, 200, contentTypes['.js'], harnessScript(this.detector));
        return;
      }
      if (url.pathname === '/__stub/chromiumdash/fetch_releases') {
        // what https://chromiumdash.appspot.com/fetch_releases answers for the latest stable release
        const releases = [{ version: this.stubs.chromeStableVersion, time: Date.now() }];
        this.send(res, 200, contentTypes['.json'], JSON.stringify(releases), {
          'access-control-allow-origin': '*',
        });
        return;
      }
      if (url.pathname === '/__stub/csp-probe.js') {
        // the rebrowser bypassCsp test loads this from the other loopback site; a page CSP must block it
        this.send(res, 200, contentTypes['.js'], '/* loaded: the page CSP was bypassed */');
        return;
      }
      if (url.pathname === '/favicon.ico' && !this.exists('favicon.ico')) {
        this.send(res, 404, 'text/plain', 'not found');
        return;
      }
      this.serveFile(url, res);
    } catch (error) {
      this.send(res, 500, 'text/plain', String(error?.stack ?? error));
    }
  }

  private serveFile(url: URL, res: Http.ServerResponse): void {
    let relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (relativePath === '' || relativePath.endsWith('/')) relativePath += 'index.html';

    const detectorDir = Path.join(publicDir, this.detector.directory);
    const filePath = Path.resolve(detectorDir, relativePath);
    if (!filePath.startsWith(detectorDir + Path.sep)) {
      this.send(res, 403, 'text/plain', 'forbidden');
      return;
    }

    let body: Buffer | string;
    const generated = this.detector.generatedFiles?.[relativePath];
    if (generated) {
      body = generated;
    } else if (Fs.existsSync(filePath) && Fs.statSync(filePath).isFile()) {
      body = Fs.readFileSync(filePath);
    } else {
      this.send(res, 404, 'text/plain', 'not found');
      return;
    }

    const patches = this.detector.patches.filter(x => x.file === relativePath);
    if (patches.length) body = applyPatches(relativePath, body.toString('utf8'), patches);

    if (relativePath === this.detector.entryFile) {
      body = body
        .toString()
        .replace('</body>', `<script src="/__harness/report.js"></script>\n</body>`);
    }

    const type = contentTypes[Path.extname(filePath)] ?? 'application/octet-stream';
    this.send(res, 200, type, body);
  }

  private receiveResult(url: URL, req: Http.IncomingMessage, res: Http.ServerResponse): void {
    const runId = url.searchParams.get('harnessRun');
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      let result: any;
      try {
        result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch (error) {
        this.send(res, 400, 'text/plain', 'invalid json');
        return;
      }
      this.send(res, 204, 'text/plain', '');
      this.received.set(runId, result);
      const pending = this.pending.get(runId);
      if (pending) {
        clearTimeout(pending.timer);
        this.pending.delete(runId);
        pending.resolve(result);
      }
    });
  }

  private exists(relativePath: string): boolean {
    return Fs.existsSync(Path.join(publicDir, this.detector.directory, relativePath));
  }

  private send(
    res: Http.ServerResponse,
    status: number,
    contentType: string,
    body: string | Buffer,
    headers: Record<string, string> = {},
  ): void {
    res.writeHead(status, { 'content-type': contentType, 'cache-control': 'no-store', ...headers });
    res.end(body);
  }
}

export function applyPatches(file: string, source: string, patches: IPatch[]): string {
  let patched = source;
  for (const patch of patches) {
    const matches =
      typeof patch.find === 'string'
        ? patched.split(patch.find).length - 1
        : (
            patched.match(new RegExp(patch.find.source, `${patch.find.flags.replace('g', '')}g`)) ??
            []
          ).length;
    if (matches !== 1) {
      throw new Error(
        `Patch "${patch.reason}" for ${file} matched ${matches} times (expected 1). Has the vendored file changed?`,
      );
    }
    patched = patched.replace(patch.find, patch.replace);
  }
  return patched;
}

/**
 * The script added to each detector's entry page. It waits until the detector has finished (its ready test, and
 * at least reportAfterMs after the script ran), then POSTs the detector's results once. It defines no globals.
 */
function harnessScript(detector: IDetector): string {
  return `(() => {
  const runId = new URLSearchParams(location.search).get('harnessRun');
  const startedAt = performance.now();
  const ready = ${detector.collector.ready};
  const collect = ${detector.collector.collect};
  let sent = false;
  const send = async (timedOut) => {
    if (sent) return;
    sent = true;
    let results;
    let error;
    try {
      results = await collect();
    } catch (e) {
      error = String(e && e.stack || e);
    }
    await fetch('/__harness/results?harnessRun=' + encodeURIComponent(runId), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ results, error, timedOut, msSinceHarness: performance.now() - startedAt }),
    });
  };
  const check = () => {
    const elapsed = performance.now() - startedAt;
    let isReady = false;
    try {
      isReady = !!ready();
    } catch (e) {}
    if (elapsed >= ${detector.collector.reportAfterMs} && isReady) return send(false);
    if (elapsed >= ${detector.collector.giveUpAfterMs}) return send(true);
    setTimeout(check, 250);
  };
  check();
})();
`;
}
