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
exports.createIpcSocketPath = createIpcSocketPath;
const os = __importStar(require("os"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
let shortDir;
function createIpcSocketPath(name) {
    if (os.platform() === 'win32') {
        return `\\\\.\\pipe\\${name}`;
    }
    const path = `${os.tmpdir()}/${name}.sock`;
    // macOS has 104 bytes for sun_path including the terminating NUL.
    if (Buffer.byteLength(path) <= 103)
        return path;
    if (!shortDir) {
        const directory = (0, node_fs_1.mkdtempSync)('/tmp/hero-ipc-');
        shortDir = directory;
        process.once('exit', () => {
            try {
                (0, node_fs_1.rmdirSync)(directory);
            }
            catch {
                // Never remove a socket still in use.
            }
        });
    }
    const id = (0, node_crypto_1.createHash)('sha256').update(name).digest('hex');
    return `${shortDir}/${id}.sock`;
}
//# sourceMappingURL=IpcUtils.js.map