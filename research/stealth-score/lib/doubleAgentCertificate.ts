import { spawnSync } from 'child_process';
import { X509Certificate } from 'crypto';
import * as Fs from 'fs';
import * as Path from 'path';

const validDays = 30;
// a run takes minutes; a certificate this close to its end is replaced before it starts
const minimumRemainingMs = 24 * 60 * 60e3;

/**
 * Creates the self-signed certificate DoubleAgent's servers use on this machine (fullchain.pem and privkey.pem) when
 * it is missing, unreadable or expired. A valid one is kept, whoever made it. Returns whether it created one.
 */
export function ensureCertificate(
  certsDir: string,
  hostNames: string[],
  now = Date.now(),
): boolean {
  const certPath = Path.join(certsDir, 'fullchain.pem');
  const keyPath = Path.join(certsDir, 'privkey.pem');
  if (Fs.existsSync(keyPath) && isValid(certPath, now)) return false;

  // made in a folder of its own and then moved, so a failed run leaves no half-written pair
  const workDir = Fs.mkdtempSync(Path.join(certsDir, '.new-'));
  try {
    // -config, not -addext, so macOS's LibreSSL works too
    const configPath = Path.join(workDir, 'openssl.cnf');
    const altNames = hostNames.map(x => `DNS:${x}`).join(',');
    Fs.writeFileSync(
      configPath,
      `[req]\ndistinguished_name=dn\n[dn]\n[san]\nsubjectAltName=${altNames}\n`,
    );
    const newKeyPath = Path.join(workDir, 'privkey.pem');
    const newCertPath = Path.join(workDir, 'fullchain.pem');
    runOpenssl([
      ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', String(validDays)],
      ...['-keyout', newKeyPath, '-out', newCertPath],
      ...['-subj', `/CN=${hostNames[0]}`, '-extensions', 'san', '-config', configPath],
    ]);
    Fs.renameSync(newKeyPath, keyPath);
    Fs.renameSync(newCertPath, certPath);
  } finally {
    Fs.rmSync(workDir, { recursive: true, force: true });
  }
  return true;
}

function isValid(certPath: string, now: number): boolean {
  try {
    const { validTo } = new X509Certificate(Fs.readFileSync(certPath));
    return Date.parse(validTo) - now > minimumRemainingMs;
  } catch {
    return false;
  }
}

function runOpenssl(args: string[]): void {
  const commands = ['openssl'];
  // Git for Windows has one, but doesn't put it on PATH
  if (process.platform === 'win32') commands.push('C:\\Program Files\\Git\\usr\\bin\\openssl.exe');
  for (const command of commands) {
    const { error, status, stderr } = spawnSync(command, args, { encoding: 'utf8' });
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') continue;
    if (error) throw error;
    if (status !== 0) {
      throw new Error(`openssl could not create DoubleAgent's certificate:\n${stderr}`);
    }
    return;
  }
  throw new Error(
    "openssl not found: DoubleAgent's certificate needs it. Put it on PATH (on Windows, install Git for Windows).",
  );
}
