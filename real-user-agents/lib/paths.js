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
exports.dataDir = void 0;
exports.getDataFilePath = getDataFilePath;
exports.readDataFile = readDataFile;
const fs_1 = require("fs");
const Path = __importStar(require("path"));
const Paths = require('../paths.json');
let PathsLocal;
try {
    PathsLocal = require('../paths.local.json');
}
catch {
    PathsLocal = {};
}
const PathsMerged = {
    ...Paths,
    ...PathsLocal,
};
exports.dataDir = Path.resolve(__dirname, '..', PathsMerged.data);
function getDataFilePath(path) {
    return Path.join(exports.dataDir, path);
}
function readDataFile(path) {
    return JSON.parse((0, fs_1.readFileSync)(getDataFilePath(path), 'utf8'));
}
//# sourceMappingURL=paths.js.map