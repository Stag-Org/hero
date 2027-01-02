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
const fs = __importStar(require("fs"));
const url_1 = require("url");
const SourceMapSupport_1 = require("./SourceMapSupport");
class SourceLoader {
    static resetCache() {
        this.sourceLines = {};
        this.fileContentsCache = {};
    }
    static clearFileCache(filepath) {
        const key = SourceMapSupport_1.SourceMapSupport.getCacheKey(filepath);
        delete this.fileContentsCache[key];
        delete this.sourceLines[key];
        SourceMapSupport_1.SourceMapSupport.clearCache(filepath);
    }
    static getSource(codeLocation) {
        if (!codeLocation)
            return null;
        const sourcePosition = SourceMapSupport_1.SourceMapSupport.getOriginalSourcePosition(codeLocation, true);
        const source = sourcePosition.source ?? sourcePosition.filename;
        if (!source)
            return null;
        const key = SourceMapSupport_1.SourceMapSupport.getCacheKey(source);
        const code = sourcePosition.content;
        if (!this.sourceLines[key]) {
            const file = code || this.getFileContents(source);
            if (!file)
                return null;
            this.sourceLines[key] = file.split(/\r?\n/);
        }
        const line = this.sourceLines[key][sourcePosition.line - 1];
        return line === undefined ? null : { ...sourcePosition, source, code: line };
    }
    static getSourceLines(codeLocation) {
        if (!codeLocation)
            return [];
        const source = this.getSource(codeLocation);
        if (source?.source)
            return this.sourceLines[SourceMapSupport_1.SourceMapSupport.getCacheKey(source.source)];
        return [];
    }
    static getFileContents(filepath, cache = true) {
        if (!filepath)
            return null;
        const cacheKey = SourceMapSupport_1.SourceMapSupport.getCacheKey(filepath);
        if (cache && cacheKey in this.fileContentsCache)
            return this.fileContentsCache[cacheKey];
        // Trim the path to make sure there is no extra whitespace.
        let lookupFilepath = filepath.trim();
        if (filepath.startsWith('file://')) {
            lookupFilepath = new url_1.URL(filepath);
        }
        let data = null;
        try {
            data = fs.readFileSync(lookupFilepath, 'utf8');
        }
        catch {
            // couldn't read
        }
        if (cache) {
            this.fileContentsCache[cacheKey] = data;
        }
        return data;
    }
    static setFileContents(filepath, data) {
        const cacheKey = SourceMapSupport_1.SourceMapSupport.getCacheKey(filepath);
        this.fileContentsCache[cacheKey] = data;
        delete this.sourceLines[cacheKey];
    }
}
SourceLoader.sourceLines = {};
SourceLoader.fileContentsCache = {};
exports.default = SourceLoader;
//# sourceMappingURL=SourceLoader.js.map