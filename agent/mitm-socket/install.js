"use strict";
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const { httpGet } = require('@stag-org/commons/lib/downloadFile');
const { createHash } = require('crypto');
const { gunzipSync } = require('zlib');
const packageJson = require('./package.json');
const arch = process.env.npm_config_cpu || os.arch();
const platform = process.env.npm_config_os || os.platform();
const goos = platform === 'win32' ? 'windows' : platform;
const goarch = ['x64', 'x86_64'].includes(arch) ? 'amd64' : arch === 'ia32' ? '386' : arch;
const outDir = `${__dirname}/dist/${platform}-${arch}`;
if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
}
const { version } = packageJson;
// Stag-Org builds its own binaries (new-version.yml publishes them when a v<version> tag is pushed). Ulixee's
// releases don't have the Chrome 155+ ClientHello. ULX_MITM_SOCKET_RELEASES_URL points at a mirror of the release.
const releasesAssetsUrl = process.env.ULX_MITM_SOCKET_RELEASES_URL ||
    `https://github.com/Stag-Org/hero/releases/download/v${version}`;
// The published package has the release's connect.checksum ("Publish Packages" adds it), so a download is checked
// against checksums that were not downloaded with it. A package without it (eg, installed from the repository) only
// downloads when ULX_MITM_SOCKET_RELEASES_URL names the release whose connect.checksum to use.
const packagedChecksumsPath = `${__dirname}/connect.checksum`;
const forceBuild = Boolean(JSON.parse(process.env.ULX_MITM_REBUILD_SOCKET || 'false'));
(async function install() {
    let programName = 'connect';
    const filename = buildFilename();
    if (platform === 'win32') {
        programName += '.exe';
    }
    try {
        if (fs.existsSync(`${__dirname}/dist/artifacts.json`)) {
            const artifacts = JSON.parse(fs.readFileSync(`${__dirname}/dist/artifacts.json`, 'utf8'));
            const artifact = artifacts.find(x => x.goos === goos && x.goarch === goarch);
            if (artifact) {
                fs.copyFileSync(artifact.path, `${outDir}/${artifact.name}`);
                saveVersion();
                console.log('Successfully copied Agent connect library');
            }
        }
    }
    catch (err) {
        console.log('Error copying Agent connect library from prebuilds', err);
    }
    const installed = getInstalledVersion();
    if (!forceBuild && installed && installed.trim() === version && isBinaryInstalled(programName)) {
        console.log('Latest Agent connect library already installed');
        process.exit(0);
    }
    const checksum = await getSourceChecksum(filename);
    const filepath = `${releasesAssetsUrl}/${filename}`;
    if (!checksum) {
        if (tryBuild(programName)) {
            saveVersion();
            console.log('Successfully compiled Agent connect library');
            process.exit(0);
        }
        const goVersionNeeded = getGoVersionNeeded();
        if (forceBuild) {
            console.log(`You requested to rebuild the Ulixee Unblocked Agent connect library, but the needed version of golang is not available. Please install golang ${goVersionNeeded} and try again.`);
        }
        else {
            console.log(`The architecture file you need for the Agent connect library (${filepath}) is not available, or there is no checksum to check it against.\n\n
You can install golang ${goVersionNeeded} (https://golang.org/) and run "go build" from the mitm-socket/go directory,
or set ULX_MITM_SOCKET_RELEASES_URL to the release to download it from and use its connect.checksum (eg, https://github.com/Stag-Org/hero/releases/download/v${version})\n\n`);
        }
        process.exit(1);
    }
    console.log('Downloading Agent connect library from %s (checksum=%s)', filepath, checksum);
    let zippedFile;
    try {
        zippedFile = await download(filepath);
    }
    catch (error) {
        if (!tryBuild(programName))
            throw error;
        saveVersion();
        process.exit(0);
    }
    const downloadedChecksum = getFileChecksum(zippedFile);
    if (downloadedChecksum !== checksum) {
        console.log('WARN!! Checksum mismatch for the Agent connect library. It was not installed.', {
            checksum,
            downloadedChecksum,
        });
        process.exit(1);
    }
    const file = gunzipSync(zippedFile);
    fs.writeFileSync(`${outDir}/${programName}`, file);
    fs.chmodSync(`${outDir}/${programName}`, 0o755);
    saveVersion();
    console.log('Successfully downloaded');
    process.exit(0);
})().catch(err => {
    console.log('Could not install MitmSocket library', err);
    process.exit(1);
});
function tryBuild(programName) {
    const goVersionNeeded = getGoVersionNeeded();
    const isGoInstalled = isGoVersionInstalled(goVersionNeeded);
    console.log('Is go installed? %s, %s', goVersionNeeded, isGoInstalled);
    if (isGoInstalled) {
        if (compile()) {
            fs.renameSync(`${__dirname}/go/${programName}`, `${outDir}/${programName}`);
            return true;
        }
    }
    return false;
}
function getInstalledVersion() {
    if (fs.existsSync(`${outDir}/version`)) {
        return fs.readFileSync(`${outDir}/version`, 'utf8');
    }
    return null;
}
function isBinaryInstalled(programName) {
    return fs.existsSync(`${outDir}/${programName}`);
}
function saveVersion() {
    fs.writeFileSync(`${outDir}/version`, version);
}
function buildFilename() {
    let arch_name = arch;
    let platform_name = String(platform);
    if (arch === 'x64')
        arch_name = 'x86_64';
    if (platform === 'win32') {
        platform_name = 'win';
    }
    if (platform === 'darwin') {
        platform_name = 'mac';
    }
    return `connect_${version}_${platform_name}_${arch_name}.gz`;
}
function download(filepath) {
    return new Promise((resolve, reject) => {
        const req = httpGet(filepath, async (res) => {
            if (res.statusCode >= 400) {
                return reject(new Error(`ERROR downloading needed Agent library - ${res.statusCode}:${res.statusMessage}`));
            }
            try {
                const buffer = [];
                for await (const chunk of res) {
                    buffer.push(chunk);
                }
                const output = Buffer.concat(buffer);
                resolve(output);
            }
            catch (err) {
                reject(err);
            }
        });
        req.on('error', err => {
            console.log('ERROR downloading needed Agent library %s', filepath, err);
            reject(err);
        });
    });
}
function getFileChecksum(file) {
    return createHash('sha256').update(file).digest().toString('hex');
}
async function getSourceChecksum(filename) {
    if (forceBuild)
        return null;
    let checksum;
    if (fs.existsSync(packagedChecksumsPath)) {
        checksum = fs.readFileSync(packagedChecksumsPath, 'utf8');
    }
    else if (process.env.ULX_MITM_SOCKET_RELEASES_URL) {
        try {
            checksum = (await download(`${releasesAssetsUrl}/connect.checksum`)).toString('utf8');
        }
        catch (err) {
            // No release for this version yet (or no network): build with Go if it's installed.
            console.log('Could not download %s/connect.checksum (%s). Will try to build with Go instead.', releasesAssetsUrl, err.message);
            return null;
        }
    }
    else {
        console.log('This package has no connect.checksum to check a downloaded Agent connect library against. Will try to build with Go instead.');
        return null;
    }
    const match = checksum.split(/\r?\n/).find(x => x.endsWith(filename));
    const expectedChecksum = match ? match.split(/\s+/).shift() : undefined;
    if (!expectedChecksum) {
        console.warn(`connect.checksum has no checksum for ${filename}`);
        return null;
    }
    return expectedChecksum;
}
/////// /// GO BUILD ////////////////////////////////////////////////////////////////////////////////
function compile() {
    try {
        execSync('go build', {
            cwd: `${__dirname}/go`,
            env: { ...process.env, GOOS: goos, GOARCH: goarch },
        });
        return true;
    }
    catch (err) {
        console.log('Error compiling Agent MitmSocket library.', err.message);
        return false;
    }
}
function getGoVersionNeeded() {
    const goMod = fs.readFileSync(`${__dirname}/go/go.mod`, 'utf8');
    const goMatch = goMod.match(/go ([\d.]+)/);
    return goMatch[1];
}
function isGoVersionInstalled(wantedVersion) {
    const goVersionNeeded = wantedVersion.split('.');
    try {
        const goVersionResult = execSync('go version', { encoding: 'utf8' });
        const goVersion = goVersionResult.match(/go version go(\d+\.\d+)(?:\.\d+)?(?:[-.][^\s]+)?\s+\w+\/\w+/);
        if (!goVersion || !goVersion.length)
            return false;
        if (goVersion && goVersion.length) {
            const versionParts = goVersion[1].split('.');
            if (versionParts[0] !== goVersionNeeded[0])
                return false;
            if (parseInt(versionParts[1], 10) < parseInt(goVersionNeeded[1], 10))
                return false;
            return true;
        }
    }
    catch (err) {
        return false;
    }
}
//# sourceMappingURL=install.js.map