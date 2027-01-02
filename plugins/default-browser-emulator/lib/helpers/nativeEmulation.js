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
exports.isNativeEmulation = isNativeEmulation;
exports.getHostOperatingSystem = getHostOperatingSystem;
exports.hostPlatformVersion = hostPlatformVersion;
exports.hostUserAgentString = hostUserAgentString;
exports.hostUserAgentOption = hostUserAgentOption;
exports.hostUserAgentData = hostUserAgentData;
const child_process_1 = require("child_process");
const Os = __importStar(require("os"));
const buildUserAgentData_1 = require("./buildUserAgentData");
/**
 * Native mode (#45): the session claims to be the machine Hero runs on, with the Chrome that runs. No injected
 * scripts, no device overrides. Set per session with `emulation: 'native'`, or for a whole process with
 * ULX_EMULATION=native.
 */
function isNativeEmulation(profile) {
    const emulation = profile?.options?.emulation ?? process.env.ULX_EMULATION;
    return emulation === 'native';
}
let hostOperatingSystem;
function getHostOperatingSystem(platform = process.platform) {
    if (platform === process.platform && hostOperatingSystem)
        return hostOperatingSystem;
    let result;
    if (platform === 'win32') {
        // Chrome reports Windows.Foundation.UniversalApiContract's version (Windows 11: 13 and above), from the registry
        // (GetUniversalApiContractVersion in components/embedder_support/user_agent_utils.cc)
        const contract = readWindowsUniversalApiContract();
        const build = Number(Os.release().split('.')[2] ?? 0);
        result = {
            platform: 'Windows',
            cleanName: 'windows',
            version: { major: build >= 22000 ? '11' : '10', minor: '0' },
            platformVersion: contract ?? (build >= 22000 ? '19.0.0' : '10.0.0'),
        };
    }
    else if (platform === 'darwin') {
        const productVersion = readMacProductVersion() || '15.0.0';
        const [major = '15', minor = '0', patch = '0'] = productVersion.split('.');
        result = {
            platform: 'macOS',
            cleanName: 'mac-os',
            version: { major, minor, patch },
            platformVersion: `${major}.${minor}.${patch}`,
        };
    }
    else {
        // Chrome on Linux reports no platform version
        result = {
            platform: 'Linux',
            cleanName: 'linux',
            version: { major: '0', minor: '0' },
            platformVersion: '',
        };
    }
    if (platform === process.platform)
        hostOperatingSystem = result;
    return result;
}
/**
 * Sec-CH-UA-Platform-Version as the given Chrome reports it on this machine. Chrome on Linux reported the kernel
 * version (major.minor.patch of uname's release) until Chrome 137, which made it empty (crrev 1452234).
 */
function hostPlatformVersion(chromeMajor, platform = process.platform) {
    const os = getHostOperatingSystem(platform);
    if (os.platform !== 'Linux' || chromeMajor >= 137)
        return os.platformVersion;
    const [major = 0, minor = 0, patch = 0] = Os.release()
        .split(/[.-]/)
        .map(x => Number.parseInt(x, 10));
    return [major, minor, patch].map(x => (Number.isFinite(x) ? x : 0)).join('.');
}
/**
 * The user agent Chrome sends on this machine (the reduced form every Chrome sends since Chrome 110: frozen
 * operating system version and minor version numbers), without headless mode's "HeadlessChrome" token.
 */
function hostUserAgentString(chromeMajor, platform = process.platform) {
    let system = 'X11; Linux x86_64';
    if (platform === 'win32')
        system = 'Windows NT 10.0; Win64; x64';
    if (platform === 'darwin')
        system = 'Macintosh; Intel Mac OS X 10_15_7';
    return `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
}
/** A user agent option for this machine and the given Chrome (what the session reports about itself). */
function hostUserAgentOption(browserEngine) {
    const [major, minor = '0', build = '0', patch = '0'] = browserEngine.fullVersion.split('.');
    const os = getHostOperatingSystem();
    return {
        browserName: 'chrome',
        browserVersion: { major, minor, build, patch },
        operatingSystemCleanName: os.cleanName,
        operatingSystemVersion: { ...os.version },
        uaClientHintsPlatformVersion: hostPlatformVersion(Number(major)),
        string: hostUserAgentString(major),
    };
}
/**
 * The client hints Chrome reports on this machine, for the user agent override that headless mode needs: an
 * override without them empties navigator.userAgentData. The brands of a Chrome version are the same on every
 * operating system, so they come from the emulator data.
 */
function hostUserAgentData(browserEngine, brands) {
    const fullVersion = browserEngine.fullVersion;
    const isArm = process.arch === 'arm64' || process.arch === 'arm';
    const os = getHostOperatingSystem();
    return {
        brands,
        fullVersionList: brands.map(x => ({
            brand: x.brand,
            version: (0, buildUserAgentData_1.isPlaceholderBrand)(x.brand) ? `${x.version}.0.0.0` : fullVersion,
        })),
        uaFullVersion: fullVersion,
        platform: os.platform,
        platformVersion: hostPlatformVersion(Number(fullVersion.split('.')[0])),
        architecture: isArm ? 'arm' : 'x86',
        bitness: process.arch === 'ia32' || process.arch === 'arm' ? '32' : '64',
        model: '',
        mobile: false,
        wow64: false,
        formFactors: ['Desktop'],
    };
}
function readMacProductVersion() {
    try {
        return (0, child_process_1.execFileSync)('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim();
    }
    catch {
        return '';
    }
}
function readWindowsUniversalApiContract() {
    try {
        const output = (0, child_process_1.execFileSync)('reg', [
            'query',
            'HKLM\\SOFTWARE\\Microsoft\\WindowsRuntime\\WellKnownContracts',
            '/v',
            'Windows.Foundation.UniversalApiContract',
        ], { encoding: 'utf8' });
        const match = output.match(/REG_DWORD\s+0x([0-9a-f]+)/i);
        if (!match)
            return null;
        // major version in the high 16 bits, minor in the low ones
        const value = Number.parseInt(match[1], 16);
        return `${value >>> 16}.${value & 0xffff}.0`;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=nativeEmulation.js.map