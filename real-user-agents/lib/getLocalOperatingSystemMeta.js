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
exports.default = getLocalOperatingSystemMeta;
const Os = __importStar(require("os"));
const OsUtils_1 = require("./OsUtils");
const VersionUtils_1 = require("./VersionUtils");
const darwinToMacOsVersionMap = __importStar(require("../data/os-mappings/darwinToMacOsVersionMap.json"));
const windowsToWindowsVersionMap = __importStar(require("../data/os-mappings/windowsToWindowsVersionMap.json"));
function getLocalOperatingSystemMeta(platform = Os.platform(), release = Os.release()) {
    const name = extractOsName(platform);
    const version = extractOsVersion(platform, release);
    return { name, version };
}
function extractOsName(platform) {
    return platformToOsName[platform.toLowerCase()];
}
function extractOsVersion(platform, release) {
    let versionStr = '';
    if (platform === 'darwin') {
        versionStr = extractMacOsVersion(release);
    }
    else if (platform === 'win32') {
        versionStr = extractWindowsVersion(release);
    } // else if linux then no version
    return versionStr.split('.').slice(0, 2).join('-');
}
// Windows 11 still reports kernel version 10.0: only its build number, 22000 and up, tells it apart (#184)
const firstWindows11Build = 22000;
function extractWindowsVersion(release) {
    // there is no guarantee we have an exact match, so let's get the closest
    const [major, minor, build] = release.split('.');
    if (Number(major) === 10 && Number(minor) === 0 && Number(build) >= firstWindows11Build) {
        return windowsVersionMap['11.0'];
    }
    const majors = Object.keys(windowsVersionTree).map(x => Number(x));
    const majorMatch = (0, VersionUtils_1.getClosestNumberMatch)(Number(major), majors);
    let versionMatch = `${majorMatch}`;
    const minors = Object.keys(windowsVersionTree[majorMatch]).map(x => Number(x));
    const minorMatch = (0, VersionUtils_1.getClosestNumberMatch)(Number(minor), minors);
    versionMatch += `.${minorMatch}`;
    return windowsVersionMap[versionMatch];
}
function extractMacOsVersion(release) {
    // there is no guarantee we have an exact match, so let's get the closest
    const [major, minor, build] = release.split('.');
    const majors = Object.keys(darwinVersionTree).map(x => Number(x));
    const majorMatch = (0, VersionUtils_1.getClosestNumberMatch)(Number(major), majors);
    let versionMatch = `${majorMatch}`;
    const minors = Object.keys(darwinVersionTree[majorMatch]).map(x => Number(x));
    const minorMatch = (0, VersionUtils_1.getClosestNumberMatch)(Number(minor), minors);
    versionMatch += `.${minorMatch}`;
    const builds = darwinVersionTree[majorMatch][minorMatch];
    if (builds.length && (build || !(versionMatch in darwinToMacOsVersionMap))) {
        const buildMatch = (0, VersionUtils_1.getClosestNumberMatch)(Number(build ?? 0), builds.map(Number));
        versionMatch += `.${buildMatch}`;
    }
    const versionString = darwinToMacOsVersionMap[versionMatch];
    return (0, OsUtils_1.convertMacOsVersionString)(versionString);
}
const platformToOsName = {
    darwin: 'mac-os',
    win32: 'windows',
    linux: 'linux',
    aix: 'linux',
    freebsd: 'linux',
    openbsd: 'linux',
    sunos: 'linux',
};
const windowsVersionMap = windowsToWindowsVersionMap;
const darwinVersionTree = (0, VersionUtils_1.convertVersionsToTree)(Object.keys(darwinToMacOsVersionMap));
const windowsVersionTree = (0, VersionUtils_1.convertVersionsToTree)(Object.keys(windowsToWindowsVersionMap));
//# sourceMappingURL=getLocalOperatingSystemMeta.js.map