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
exports.existsAsync = existsAsync;
exports.copyDir = copyDir;
exports.readFileAsJson = readFileAsJson;
exports.safeOverwriteFile = safeOverwriteFile;
exports.cleanHomeDir = cleanHomeDir;
const fs_1 = require("fs");
const Os = __importStar(require("os"));
const crypto = __importStar(require("crypto"));
const TypeSerializer_1 = __importDefault(require("./TypeSerializer"));
async function existsAsync(path) {
    try {
        await fs_1.promises.access(path);
        return true;
    }
    catch (_) {
        return false;
    }
}
async function copyDir(fromDir, toDir) {
    await fs_1.promises.mkdir(toDir, { recursive: true });
    for (const file of await fs_1.promises.readdir(fromDir, { withFileTypes: true })) {
        const path = `${fromDir}/${file.name}`;
        if (file.isDirectory())
            await copyDir(path, `${toDir}/${file.name}`);
        else
            await fs_1.promises.copyFile(path, `${toDir}/${file.name}`);
    }
}
async function readFileAsJson(path) {
    const buffer = await fs_1.promises.readFile(path, 'utf8').catch(() => null);
    if (!buffer)
        return null;
    return TypeSerializer_1.default.parse(buffer);
}
// Nodejs doesn't guarantee it will complete writing to the file if multiple processes are writing and/or the process shuts down.
async function safeOverwriteFile(path, body) {
    if (await existsAsync(path)) {
        const tempId = crypto.randomBytes(16).toString('hex');
        const tmpPath = `${path}.${tempId}`;
        await fs_1.promises.writeFile(tmpPath, body);
        await fs_1.promises.rename(tmpPath, path);
    }
    else {
        await fs_1.promises.writeFile(path, body);
    }
}
const homeDirReplace = new RegExp(Os.homedir(), 'g');
function cleanHomeDir(str) {
    return str.replace(homeDirReplace, '~');
}
//# sourceMappingURL=fileUtils.js.map