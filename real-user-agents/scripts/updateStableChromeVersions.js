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
exports.default = updateStableChromeVersions;
require("@stag-org/commons/lib/SourceMapSupport");
const Fs = __importStar(require("fs"));
const axios_1 = __importDefault(require("axios"));
const paths_1 = require("../lib/paths");
const chromeVersionsPath = (0, paths_1.getDataFilePath)('stableChromeVersions.json');
/**
 * versions.json of Stag-Org/chrome-versions (CHROME_VERSIONS_REPO to override). The repository is
 * private, so it is read through the GitHub API when CHROME_VERSIONS_TOKEN, GITHUB_TOKEN or GH_TOKEN
 * is set.
 */
function getChromeVersionsJsonRequest() {
    const repo = process.env.CHROME_VERSIONS_REPO || 'Stag-Org/chrome-versions';
    const token = process.env.CHROME_VERSIONS_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    if (!token)
        return { url: `https://raw.githubusercontent.com/${repo}/main/versions.json` };
    return {
        url: `https://api.github.com/repos/${repo}/contents/versions.json?ref=main`,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json' },
    };
}
async function updateStableChromeVersions() {
    const { url, headers } = getChromeVersionsJsonRequest();
    const response = await axios_1.default.get(url, {
        headers,
        responseType: 'json',
    });
    console.log(response.data);
    const json = response.data;
    const versionsByMajor = {};
    for (const [version, os] of Object.entries(json)) {
        const [major /* zero */, , build, patch] = version.split('.').filter(Boolean).map(Number);
        // the patches are of one build: a major version's newest
        if (versionsByMajor[major]?.build > build)
            continue;
        if (versionsByMajor[major]?.build !== build) {
            versionsByMajor[major] = { byOs: { mac: [], win: [], linux: [] }, build };
        }
        const byOs = versionsByMajor[major].byOs;
        if (os.mac) {
            byOs.mac.push(patch);
            byOs.mac.sort((a, b) => b - a);
        }
        if (os.linux) {
            byOs.linux.push(patch);
            byOs.linux.sort((a, b) => b - a);
        }
        if (os.win32) {
            byOs.win.push(patch);
            byOs.win.sort((a, b) => b - a);
        }
    }
    const entries = Object.entries(versionsByMajor).sort((a, b) => {
        return Number(b[0]) - Number(a[0]);
    });
    const supportedVersions = [];
    for (const [majorVersion, parts] of entries) {
        supportedVersions.push({
            id: `chrome-${majorVersion}-0`,
            name: 'chrome',
            majorVersion: Number(majorVersion),
            buildVersion: parts.build,
            stablePatchesByOs: parts.byOs,
        });
    }
    await Fs.promises.writeFile(chromeVersionsPath, `${JSON.stringify(supportedVersions, null, 2)}\n`);
    console.log('---------------------');
    console.log(`FINISHED exporting supported browsers`);
}
//# sourceMappingURL=updateStableChromeVersions.js.map