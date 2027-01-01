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
const downloadFile_1 = require("@stag-org/commons/lib/downloadFile");
const Tar = __importStar(require("tar"));
const zlib_1 = require("zlib");
const paths_1 = require("../paths");
/**
 * Download the latest data files for the browser engines into ./data
 */
const url = 'https://github.com/Stag-Org/unblocked-emulator-data/archive/refs/heads/main.tar.gz';
(async function downloadData() {
    return new Promise((resolve, reject) => {
        const request = (0, downloadFile_1.httpGet)(url, response => {
            if (response.statusCode !== 200) {
                const error = new Error(`Download failed: server returned code ${response.statusCode}. URL: ${url}`);
                // consume response data to free up memory
                response.resume();
                reject(error);
                return;
            }
            response
                .pipe((0, zlib_1.createGunzip)())
                .pipe(Tar.extract({
                filter: (path, entry) => {
                    const prefix = path.indexOf('/as-chrome-');
                    if (prefix !== -1) {
                        // @ts-expect-error
                        entry.path = path.substring(prefix + 1);
                    }
                    return true;
                },
                cwd: paths_1.emulatorDataDir,
            }))
                .on('finish', resolve);
        });
        request.once('error', reject);
    });
})()
    .then(() => {
    console.info('Browser data downloaded successfully');
    process.exit(0);
    return null;
})
    .catch(console.error);
//# sourceMappingURL=downloadData.js.map