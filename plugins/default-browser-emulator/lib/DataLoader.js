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
exports.loadData = loadData;
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const BrowserData_1 = __importDefault(require("./BrowserData"));
const paths_1 = require("../paths");
class DataLoader {
    constructor(dataDir = paths_1.emulatorDataDir) {
        this.browserOsEmulatorsByVersion = {};
        this.osDataDirs = new Set();
        this.baseDir = Path.join(__dirname, '..');
        this.dataDir = dataDir;
        const browsers = Fs.readdirSync(this.dataDir);
        for (const browser of browsers) {
            if (browser.startsWith('as-') && Fs.statSync(`${this.dataDir}/${browser}`).isDirectory()) {
                this.browserOsEmulatorsByVersion[browser] = {};
                for (const osDir of Fs.readdirSync(`${this.dataDir}/${browser}`)) {
                    if (osDir.startsWith('as-') &&
                        Fs.statSync(`${this.dataDir}/${browser}/${osDir}`).isDirectory()) {
                        const isMac = osDir.startsWith('as-mac');
                        const version = osDir.replace('as-mac-os-', '').replace('as-windows-', '');
                        const name = isMac ? 'mac-os' : 'windows';
                        this.browserOsEmulatorsByVersion[browser][name] ??= [];
                        this.browserOsEmulatorsByVersion[browser][name].push(version);
                        this.osDataDirs.add(`${this.dataDir}/${browser}/${osDir}`);
                    }
                }
            }
        }
    }
    isSupportedEmulatorOs(osDir) {
        return this.osDataDirs.has(osDir);
    }
    isInstalledBrowser(browserId) {
        const emulators = this.browserOsEmulatorsByVersion[browserId] ??
            this.browserOsEmulatorsByVersion[`as-${browserId}`];
        // a browser folder without an operating system has nothing to emulate
        return !!emulators && Object.keys(emulators).length > 0;
    }
    isInstalledBrowserAndOs(browserId, osId) {
        const path = `${this.dataDir}/as-${browserId}/as-${osId}`;
        return this.osDataDirs.has(path);
    }
    get pkg() {
        return loadData(`${this.baseDir}/package.json`);
    }
    get browserEngineOptions() {
        return loadData(`${this.dataDir}/browserEngineOptions.json`);
    }
    as(userAgentOption) {
        return new BrowserData_1.default(this, userAgentOption);
    }
    getBrowserOperatingSystemVersions(browserId, osName) {
        if (!this.browserOsEmulatorsByVersion[`as-${browserId}`])
            return [];
        return this.browserOsEmulatorsByVersion[`as-${browserId}`][osName];
    }
}
exports.default = DataLoader;
const cacheMap = {};
function loadData(path) {
    cacheMap[path] = cacheMap[path] || JSON.parse(Fs.readFileSync(path, 'utf8'));
    return cacheMap[path];
}
//# sourceMappingURL=DataLoader.js.map