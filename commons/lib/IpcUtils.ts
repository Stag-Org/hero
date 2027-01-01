import * as os from 'os';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmdirSync } from 'node:fs';

let shortDir: string | undefined;

export function createIpcSocketPath(name: string): string {
  if (os.platform() === 'win32') {
    return `\\\\.\\pipe\\${name}`;
  }
  const path = `${os.tmpdir()}/${name}.sock`;
  // macOS has 104 bytes for sun_path including the terminating NUL.
  if (Buffer.byteLength(path) <= 103) return path;
  if (!shortDir) {
    const directory = mkdtempSync('/tmp/hero-ipc-');
    shortDir = directory;
    process.once('exit', () => {
      try {
        rmdirSync(directory);
      } catch {
        // Never remove a socket still in use.
      }
    });
  }
  const id = createHash('sha256').update(name).digest('hex');
  return `${shortDir}/${id}.sock`;
}
