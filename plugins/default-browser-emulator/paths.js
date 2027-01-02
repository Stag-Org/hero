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
exports.emulatorDataDir = void 0;
exports.readDataPath = readDataPath;
const node_fs_1 = require("node:fs");
const Path = __importStar(require("path"));
const Paths = __importStar(require("./paths.json"));
function readDataPath(directory) {
    const file = Path.join(directory, 'paths.local.json');
    let raw;
    try {
        raw = (0, node_fs_1.readFileSync)(file, 'utf8');
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
        return Path.resolve(directory, Paths['emulator-data']);
    }
    let local;
    try {
        local = JSON.parse(raw.replace(/^\uFEFF/, ''));
    }
    catch {
        throw new Error(`Invalid JSON in ${file}`);
    }
    if (!local || typeof local !== 'object' || Array.isArray(local))
        throw new Error(`Expected an object in ${file}`);
    const value = 'emulator-data' in local ? local['emulator-data'] : Paths['emulator-data'];
    if (typeof value !== 'string' || !value.trim())
        throw new Error(`Invalid emulator-data path in ${file}`);
    return Path.resolve(directory, value);
}
exports.emulatorDataDir = readDataPath(__dirname);
//# sourceMappingURL=paths.js.map