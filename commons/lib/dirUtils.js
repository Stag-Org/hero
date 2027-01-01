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
exports.getDirname = getDirname;
exports.getSourcedir = getSourcedir;
exports.getClosestPackageJson = getClosestPackageJson;
exports.getDataDirectory = getDataDirectory;
exports.cleanHomeDir = cleanHomeDir;
exports.findProjectPathSync = findProjectPathSync;
exports.findProjectPathAsync = findProjectPathAsync;
const Fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const Path = __importStar(require("path"));
const url_1 = require("url");
const envUtils_1 = require("./envUtils");
const fileUtils_1 = require("./fileUtils");
function getDirname(dirnameOrUrl) {
    if (typeof dirnameOrUrl === 'string') {
        // handle file:// urls like import.meta.url
        if (dirnameOrUrl.startsWith('file://')) {
            const filename = (0, url_1.fileURLToPath)(dirnameOrUrl);
            return Path.dirname(filename);
        }
        return dirnameOrUrl;
    }
    throw new Error('Invalid argument passed to getDirname');
}
function getSourcedir(dirnameOrUrl, buildDir = 'build') {
    const dirname = Path.resolve(getDirname(dirnameOrUrl));
    let rootBuildDir = dirname;
    while (!rootBuildDir.endsWith(`${Path.sep}${buildDir}`)) {
        const parent = Path.dirname(rootBuildDir);
        if (parent === rootBuildDir)
            return null;
        rootBuildDir = parent;
    }
    const relativePath = Path.relative(rootBuildDir, dirname);
    return Path.join(buildDir, '..', relativePath);
}
function getClosestPackageJson(path) {
    while (!Fs.existsSync(Path.join(path, 'package.json'))) {
        const next = Path.dirname(path);
        if (next === path || !next) {
            return null;
        }
        path = next;
    }
    return JSON.parse(Fs.readFileSync(Path.join(path, 'package.json'), 'utf8'));
}
function getDataDirectory() {
    if (process.env.NODE_ENV === 'test' && process.env.ULX_DATA_DIR) {
        const configured = process.env.ULX_DATA_DIR;
        const envPath = (0, envUtils_1.parseEnvPath)(configured.startsWith('<DATA>')
            ? configured.replace('<DATA>', () => platformDataDirectory())
            : configured);
        if (envPath)
            return envPath;
    }
    return platformDataDirectory();
}
function platformDataDirectory() {
    if (process.platform === 'linux') {
        return process.env.XDG_DATA_HOME || Path.join(os.homedir(), '.local', 'share');
    }
    if (process.platform === 'darwin') {
        return Path.join(os.homedir(), 'Library', 'Application Support');
    }
    if (process.platform === 'win32') {
        return process.env.LOCALAPPDATA || Path.join(os.homedir(), 'AppData', 'Local');
    }
    throw new Error(`Unsupported platform: ${process.platform}`);
}
const homeDirectory = os.homedir();
function cleanHomeDir(str) {
    return homeDirectory ? str.split(homeDirectory).join('~') : str;
}
function findProjectPathSync(startingDirectory) {
    let last;
    let path = Path.resolve(startingDirectory);
    do {
        last = path;
        if (Fs.existsSync(Path.join(path, 'package.json'))) {
            return path;
        }
        path = Path.dirname(path);
    } while (path && path !== last);
    return path;
}
async function findProjectPathAsync(startingDirectory) {
    let last;
    let path = Path.resolve(startingDirectory);
    do {
        last = path;
        if (await (0, fileUtils_1.existsAsync)(Path.join(path, 'package.json'))) {
            return path;
        }
        path = Path.dirname(path);
    } while (path && path !== last);
    return path;
}
//# sourceMappingURL=dirUtils.js.map