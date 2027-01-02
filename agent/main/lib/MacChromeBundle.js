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
exports.ChromeVersionMismatchError = exports.heroChromeBundleId = void 0;
exports.prepareMacChromeBundle = prepareMacChromeBundle;
exports.ensureChromeBundleId = ensureChromeBundleId;
exports.getAppBundlePath = getAppBundlePath;
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const chrome_app_1 = __importDefault(require("@stag-org/chrome-app"));
const node_crypto_1 = require("node:crypto");
const child_process_1 = require("child_process");
const fs_1 = require("fs");
const Path = __importStar(require("path"));
const util_1 = require("util");
const { log } = (0, Logger_1.default)(module);
const execFileAsync = (0, util_1.promisify)(child_process_1.execFile);
// About 19 seconds after it starts, a Google Chrome build registers itself with GoogleUpdater, the updater that the
// Google Chrome on most Macs installs, under its bundle ID and its own path (chrome/browser/updater in Chromium). Hero
// downloads Ulixee's build of Chrome, which keeps Google's bundle ID, so it takes over the registration of the Google
// Chrome installed on the Mac. GoogleUpdater then updates Hero's copy in place to the current release, and stops
// updating the real Chrome until that runs again.
//
// With its own bundle ID, Hero's Chrome registers as an app that Google's update server doesn't know, so nothing
// updates it. Changing Info.plist invalidates the bundle's signature, which macOS enforces at launch, so the outer
// bundle is then re-signed ad hoc. Its framework and helper apps keep Ulixee's signature.
exports.heroChromeBundleId = 'org.ulixee.chrome';
const googleChromeBundleId = 'com.google.Chrome';
const lockWaitMs = 60e3;
const staleLockMs = 30e3;
class ChromeVersionMismatchError extends Error {
    constructor(appPath, expectedVersion, actualVersion) {
        const [major, minor] = expectedVersion.split('.');
        super(`Hero expected Chrome ${expectedVersion} at "${appPath}", but that app is Chrome ${actualVersion}. ` +
            `Something replaced it, most likely Google's updater (GoogleUpdater) while the copy was still registered as ` +
            `Google Chrome. Delete "${Path.dirname(appPath)}", then reinstall it from your project folder with ` +
            `node -e "require('@stag-org/chrome-${major}-${minor}/install')"`);
        this.name = 'ChromeVersionMismatchError';
    }
}
exports.ChromeVersionMismatchError = ChromeVersionMismatchError;
/**
 * Gives a Chrome that Hero downloaded on macOS its own bundle ID, so that GoogleUpdater doesn't treat it as the Google
 * Chrome installed on the Mac. Does nothing on other platforms or for a Chrome that Hero didn't download.
 */
async function prepareMacChromeBundle(engine) {
    if (process.platform !== 'darwin' || engine.name !== 'chrome')
        return;
    if (!engine.executablePath || !engine.fullVersion)
        return;
    const appPath = getAppBundlePath(engine.executablePath);
    if (!appPath)
        return;
    // only change bundles in Hero's download folder, never a Chrome the user pointed Hero at
    const browsersDir = new chrome_app_1.default(engine.fullVersion).browsersDir;
    const relativePath = Path.relative(browsersDir, appPath);
    if (!relativePath || relativePath.startsWith('..') || Path.isAbsolute(relativePath))
        return;
    try {
        await ensureChromeBundleId(appPath, engine.fullVersion);
    }
    catch (error) {
        if (error instanceof ChromeVersionMismatchError)
            throw error;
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
async function ensureChromeBundleId(appPath, expectedVersion) {
    const lockPath = `${appPath}.bundle-id-lock`;
    // Fast path: done already, and no other process is in the middle of changing it. A process changes Info.plist
    // before it re-signs, so a bundle with Hero's ID is only safe to launch once the lock is gone.
    const info = await readInfoPlist(appPath).catch(() => null);
    if (info)
        assertVersion(appPath, info, expectedVersion);
    if (info &&
        info.CFBundleIdentifier !== googleChromeBundleId &&
        !(await exists(lockPath)) &&
        (info.CFBundleIdentifier !== exports.heroChromeBundleId || (await isSignatureValid(appPath))))
        return;
    await withLock(lockPath, async () => {
        const current = await readInfoPlist(appPath);
        assertVersion(appPath, current, expectedVersion);
        if (current.CFBundleIdentifier === googleChromeBundleId) {
            await execFileAsync('/usr/bin/plutil', [
                '-replace',
                'CFBundleIdentifier',
                '-string',
                exports.heroChromeBundleId,
                getInfoPlistPath(appPath),
            ]);
        }
        else if (current.CFBundleIdentifier !== exports.heroChromeBundleId) {
            // not a bundle ID GoogleUpdater would confuse with Google Chrome
            return;
        }
        else if (await isSignatureValid(appPath)) {
            return;
        }
        // re-sign only the outer bundle: Info.plist is bound to its signature
        await execFileAsync('/usr/bin/codesign', ['--force', '--sign', '-', appPath]);
        log.info('MacChromeBundle.ChangedBundleId', {
            appPath,
            bundleId: exports.heroChromeBundleId,
            sessionId: null,
        });
    });
}
function getAppBundlePath(executablePath) {
    const contentsDir = Path.dirname(Path.dirname(executablePath));
    if (Path.basename(Path.dirname(executablePath)) !== 'MacOS')
        return null;
    if (Path.basename(contentsDir) !== 'Contents')
        return null;
    const appPath = Path.dirname(contentsDir);
    if (!appPath.endsWith('.app'))
        return null;
    return appPath;
}
function getInfoPlistPath(appPath) {
    return Path.join(appPath, 'Contents', 'Info.plist');
}
async function readInfoPlist(appPath) {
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
function assertVersion(appPath, info, expectedVersion) {
    const version = info.CFBundleShortVersionString;
    if (!version || !expectedVersion)
        return;
    if (version.split('.')[0] !== expectedVersion.split('.')[0]) {
        throw new ChromeVersionMismatchError(appPath, expectedVersion, version);
    }
}
async function isSignatureValid(appPath) {
    try {
        await execFileAsync('/usr/bin/codesign', ['--verify', appPath]);
        return true;
    }
    catch {
        return false;
    }
}
async function exists(path) {
    try {
        await fs_1.promises.stat(path);
        return true;
    }
    catch {
        return false;
    }
}
async function removeOwner(lockPath, owner) {
    // Only the observed owner can be removed. A replacement directory will
    // contain a different file, so rmdir cannot accidentally remove a successor.
    try {
        await fs_1.promises.unlink(Path.join(lockPath, owner));
        await fs_1.promises.rmdir(lockPath);
    }
    catch (error) {
        if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code ?? ''))
            throw error;
    }
}
async function recoverAbandonedLock(lockPath) {
    try {
        const stats = await fs_1.promises.lstat(lockPath);
        if (!stats.isDirectory() || Date.now() - stats.mtimeMs <= staleLockMs)
            return;
        const entries = await fs_1.promises.readdir(lockPath);
        // Older versions used empty directories.
        if (!entries.length)
            return await fs_1.promises.rmdir(lockPath);
        const match = /^owner-([1-9]\d*)-[a-f0-9-]+$/.exec(entries[0]);
        if (entries.length !== 1 || !match)
            return;
        try {
            process.kill(Number(match[1]), 0);
        }
        catch (error) {
            if (error.code === 'ESRCH')
                await removeOwner(lockPath, entries[0]);
        }
    }
    catch (error) {
        if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code ?? ''))
            throw error;
    }
}
async function withLock(lockPath, fn) {
    const waitUntil = Date.now() + lockWaitMs;
    const owner = `owner-${process.pid}-${(0, node_crypto_1.randomUUID)()}`;
    // Publish a nonempty directory atomically. POSIX rename cannot overwrite
    // a nonempty directory, even when two waiters finish recovery together.
    const candidate = await fs_1.promises.mkdtemp(lockPath + '-');
    let acquired = false;
    try {
        await fs_1.promises.writeFile(Path.join(candidate, owner), '');
        while (!acquired) {
            if (await exists(lockPath))
                await recoverAbandonedLock(lockPath);
            if (!(await exists(lockPath))) {
                try {
                    await fs_1.promises.rename(candidate, lockPath);
                    acquired = true;
                    break;
                }
                catch (error) {
                    if (!['ENOTEMPTY', 'EEXIST'].includes(error.code ?? ''))
                        throw error;
                }
            }
            if (Date.now() > waitUntil) {
                throw new Error(`Timed out waiting for another process to release "${lockPath}"`);
            }
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        await fn();
    }
    finally {
        if (acquired)
            await removeOwner(lockPath, owner);
        else
            await fs_1.promises.rm(candidate, { recursive: true, force: true });
    }
}
//# sourceMappingURL=MacChromeBundle.js.map