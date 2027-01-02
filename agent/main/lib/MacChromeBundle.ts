import Log from '@stag-org/commons/lib/Logger';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import ChromeApp from '@stag-org/chrome-app';
import { randomUUID } from 'node:crypto';
import { execFile } from 'child_process';
import { promises as Fs } from 'fs';
import * as Path from 'path';
import { promisify } from 'util';

const { log } = Log(module);
const execFileAsync = promisify(execFile);

// About 19 seconds after it starts, a Google Chrome build registers itself with GoogleUpdater, the updater that the
// Google Chrome on most Macs installs, under its bundle ID and its own path (chrome/browser/updater in Chromium). Hero
// downloads Ulixee's build of Chrome, which keeps Google's bundle ID, so it takes over the registration of the Google
// Chrome installed on the Mac. GoogleUpdater then updates Hero's copy in place to the current release, and stops
// updating the real Chrome until that runs again.
//
// With its own bundle ID, Hero's Chrome registers as an app that Google's update server doesn't know, so nothing
// updates it. Changing Info.plist invalidates the bundle's signature, which macOS enforces at launch, so the outer
// bundle is then re-signed ad hoc. Its framework and helper apps keep Ulixee's signature.
export const heroChromeBundleId = 'org.ulixee.chrome';
const googleChromeBundleId = 'com.google.Chrome';

const lockWaitMs = 60e3;
const staleLockMs = 30e3;

interface IInfoPlist {
  CFBundleIdentifier?: string;
  CFBundleShortVersionString?: string;
}

export class ChromeVersionMismatchError extends Error {
  constructor(appPath: string, expectedVersion: string, actualVersion: string) {
    const [major, minor] = expectedVersion.split('.');
    super(
      `Hero expected Chrome ${expectedVersion} at "${appPath}", but that app is Chrome ${actualVersion}. ` +
        `Something replaced it, most likely Google's updater (GoogleUpdater) while the copy was still registered as ` +
        `Google Chrome. Delete "${Path.dirname(appPath)}", then reinstall it from your project folder with ` +
        `node -e "require('@stag-org/chrome-${major}-${minor}/install')"`,
    );
    this.name = 'ChromeVersionMismatchError';
  }
}

/**
 * Gives a Chrome that Hero downloaded on macOS its own bundle ID, so that GoogleUpdater doesn't treat it as the Google
 * Chrome installed on the Mac. Does nothing on other platforms or for a Chrome that Hero didn't download.
 */
export async function prepareMacChromeBundle(engine: IBrowserEngine): Promise<void> {
  if (process.platform !== 'darwin' || engine.name !== 'chrome') return;
  if (!engine.executablePath || !engine.fullVersion) return;

  const appPath = getAppBundlePath(engine.executablePath);
  if (!appPath) return;
  // only change bundles in Hero's download folder, never a Chrome the user pointed Hero at
  const browsersDir = new ChromeApp(engine.fullVersion).browsersDir;
  const relativePath = Path.relative(browsersDir, appPath);
  if (!relativePath || relativePath.startsWith('..') || Path.isAbsolute(relativePath)) return;

  try {
    await ensureChromeBundleId(appPath, engine.fullVersion);
  } catch (error) {
    if (error instanceof ChromeVersionMismatchError) throw error;
    // A bundle Hero can't change, such as one owned by root, still launches. Chrome doesn't register a root-owned
    // bundle with GoogleUpdater, but any other one stays exposed.
    log.warn('MacChromeBundle.CouldNotChangeBundleId', {
      appPath,
      error,
      sessionId: null,
    });
  }
}

/**
 * Changes the bundle ID of the Chrome app at appPath from Google's to Hero's and re-signs it ad hoc, if that hasn't
 * been done yet. Safe to call from several processes at once.
 */
export async function ensureChromeBundleId(
  appPath: string,
  expectedVersion: string,
): Promise<void> {
  const lockPath = `${appPath}.bundle-id-lock`;

  // Fast path: done already, and no other process is in the middle of changing it. A process changes Info.plist
  // before it re-signs, so a bundle with Hero's ID is only safe to launch once the lock is gone.
  const info = await readInfoPlist(appPath).catch(() => null);
  if (info) assertVersion(appPath, info, expectedVersion);
  if (
    info &&
    info.CFBundleIdentifier !== googleChromeBundleId &&
    !(await exists(lockPath)) &&
    (info.CFBundleIdentifier !== heroChromeBundleId || (await isSignatureValid(appPath)))
  )
    return;

  await withLock(lockPath, async () => {
    const current = await readInfoPlist(appPath);
    assertVersion(appPath, current, expectedVersion);
    if (current.CFBundleIdentifier === googleChromeBundleId) {
      await execFileAsync('/usr/bin/plutil', [
        '-replace',
        'CFBundleIdentifier',
        '-string',
        heroChromeBundleId,
        getInfoPlistPath(appPath),
      ]);
    } else if (current.CFBundleIdentifier !== heroChromeBundleId) {
      // not a bundle ID GoogleUpdater would confuse with Google Chrome
      return;
    } else if (await isSignatureValid(appPath)) {
      return;
    }
    // re-sign only the outer bundle: Info.plist is bound to its signature
    await execFileAsync('/usr/bin/codesign', ['--force', '--sign', '-', appPath]);
    log.info('MacChromeBundle.ChangedBundleId', {
      appPath,
      bundleId: heroChromeBundleId,
      sessionId: null,
    });
  });
}

export function getAppBundlePath(executablePath: string): string | null {
  const contentsDir = Path.dirname(Path.dirname(executablePath));
  if (Path.basename(Path.dirname(executablePath)) !== 'MacOS') return null;
  if (Path.basename(contentsDir) !== 'Contents') return null;
  const appPath = Path.dirname(contentsDir);
  if (!appPath.endsWith('.app')) return null;
  return appPath;
}

function getInfoPlistPath(appPath: string): string {
  return Path.join(appPath, 'Contents', 'Info.plist');
}

async function readInfoPlist(appPath: string): Promise<IInfoPlist> {
  const { stdout } = await execFileAsync('/usr/bin/plutil', [
    '-convert',
    'json',
    '-o',
    '-',
    getInfoPlistPath(appPath),
  ]);
  return JSON.parse(stdout);
}

// Compares major versions only: an updater swap jumps to the current release, and a stricter check could reject a
// download whose build number differs from its package's.
function assertVersion(appPath: string, info: IInfoPlist, expectedVersion: string): void {
  const version = info.CFBundleShortVersionString;
  if (!version || !expectedVersion) return;
  if (version.split('.')[0] !== expectedVersion.split('.')[0]) {
    throw new ChromeVersionMismatchError(appPath, expectedVersion, version);
  }
}

async function isSignatureValid(appPath: string): Promise<boolean> {
  try {
    await execFileAsync('/usr/bin/codesign', ['--verify', appPath]);
    return true;
  } catch {
    return false;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await Fs.stat(path);
    return true;
  } catch {
    return false;
  }
}

async function removeOwner(lockPath: string, owner: string): Promise<void> {
  // Only the observed owner can be removed. A replacement directory will
  // contain a different file, so rmdir cannot accidentally remove a successor.
  try {
    await Fs.unlink(Path.join(lockPath, owner));
    await Fs.rmdir(lockPath);
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? ''))
      throw error;
  }
}

async function recoverAbandonedLock(lockPath: string): Promise<void> {
  try {
    const stats = await Fs.lstat(lockPath);
    if (!stats.isDirectory() || Date.now() - stats.mtimeMs <= staleLockMs) return;
    const entries = await Fs.readdir(lockPath);
    // Older versions used empty directories.
    if (!entries.length) return await Fs.rmdir(lockPath);
    const match = /^owner-([1-9]\d*)-[a-f0-9-]+$/.exec(entries[0]);
    if (entries.length !== 1 || !match) return;
    try {
      process.kill(Number(match[1]), 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH')
        await removeOwner(lockPath, entries[0]);
    }
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? ''))
      throw error;
  }
}

async function withLock(lockPath: string, fn: () => Promise<void>): Promise<void> {
  const waitUntil = Date.now() + lockWaitMs;
  const owner = `owner-${process.pid}-${randomUUID()}`;
  // Publish a nonempty directory atomically. POSIX rename cannot overwrite
  // a nonempty directory, even when two waiters finish recovery together.
  const candidate = await Fs.mkdtemp(lockPath + '-');
  let acquired = false;
  try {
    await Fs.writeFile(Path.join(candidate, owner), '');
    while (!acquired) {
      if (await exists(lockPath)) await recoverAbandonedLock(lockPath);
      if (!(await exists(lockPath))) {
        try {
          await Fs.rename(candidate, lockPath);
          acquired = true;
          break;
        } catch (error) {
          if (!['ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? ''))
            throw error;
        }
      }
      if (Date.now() > waitUntil) {
        throw new Error(`Timed out waiting for another process to release "${lockPath}"`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await fn();
  } finally {
    if (acquired) await removeOwner(lockPath, owner);
    else await Fs.rm(candidate, { recursive: true, force: true });
  }
}
