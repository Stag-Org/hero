#!/usr/bin/env node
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.installArchive = installArchive;
const downloadFile_1 = require("@stag-org/commons/lib/downloadFile");
const Tar = __importStar(require("tar"));
const fs_1 = require("fs");
const Fs = __importStar(require("fs/promises"));
const Path = __importStar(require("path"));
const promises_1 = require("stream/promises");
const paths_1 = require("../paths");
/**
 * Download the latest data files for the browser engines into ./data
 */
const url = 'https://github.com/Stag-Org/unblocked-emulator-data/archive/refs/heads/main.tar.gz';
async function installArchive(input, destination) {
    await Fs.mkdir(Path.dirname(destination), { recursive: true });
    const tmp = await Fs.mkdtemp(Path.join(Path.dirname(destination), '.hero-data-'));
    let preserveBackup = false;
    try {
        const archive = Path.join(tmp, 'dataset.tar.gz');
        const stage = Path.join(tmp, 'extracted');
        await Fs.mkdir(stage);
        await (0, promises_1.pipeline)(input, (0, fs_1.createWriteStream)(archive, { flags: 'wx' }));
        await Tar.extract({
            file: archive,
            cwd: stage,
            strip: 1,
            strict: true,
            filter: (_path, entry) => 'type' in entry && (entry.type === 'File' || entry.type === 'Directory'),
        });
        const manifest = 'browserEngineOptions.json';
        const options = JSON.parse(await Fs.readFile(Path.join(stage, manifest), 'utf8'));
        const profiles = (await Fs.readdir(stage, { withFileTypes: true })).filter(entry => entry.isDirectory() && entry.name.startsWith('as-'));
        // The catalog can include releases with no collected profile yet.
        if (!Array.isArray(options) ||
            !options.some(option => profiles.some(p => p.name === 'as-' + option?.id))) {
            throw new Error('The dataset has no profile matching its browser engine manifest');
        }
        await Fs.mkdir(destination, { recursive: true });
        // The destination can be a Git submodule. Replace only the managed entries.
        const lock = Path.join(destination, '.install-lock');
        await Fs.mkdir(lock);
        const undo = [];
        try {
            for (const name of [...profiles.map(p => p.name), manifest]) {
                const current = Path.join(destination, name);
                const backup = Path.join(tmp, 'saved-' + name);
                const incoming = Path.join(stage, name);
                try {
                    await Fs.rename(current, backup);
                    undo.push(() => Fs.rename(backup, current));
                }
                catch (error) {
                    if (error.code !== 'ENOENT')
                        throw error;
                }
                await Fs.rename(incoming, current);
                undo.push(() => Fs.rename(current, incoming));
            }
        }
        catch (error) {
            for (const restore of undo.reverse()) {
                try {
                    await restore();
                }
                catch {
                    preserveBackup = true;
                }
            }
            if (preserveBackup)
                throw new Error('Dataset rollback incomplete. Retained files at ' + tmp);
            throw error;
        }
        finally {
            await Fs.rmdir(lock);
        }
    }
    finally {
        if (!preserveBackup)
            await Fs.rm(tmp, { recursive: true, force: true });
    }
}
async function downloadData() {
    await new Promise((resolve, reject) => {
        const request = (0, downloadFile_1.httpGet)(url, response => {
            if (response.statusCode !== 200) {
                response.resume();
                reject(new Error('Dataset download failed with HTTP ' + response.statusCode));
                return;
            }
            installArchive(response, paths_1.emulatorDataDir).then(resolve, reject);
        });
        request.once('error', reject);
    });
}
if (require.main === module) {
    downloadData()
        .then(() => console.info('Browser data downloaded successfully'))
        .catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
}
//# sourceMappingURL=downloadData.js.map