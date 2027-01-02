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
exports.default = findUaClientHintsPlatformVersion;
const fs_1 = require("fs");
const Path = __importStar(require("path"));
const paths_1 = require("./paths");
let data;
function findUaClientHintsPlatformVersion(osId) {
    if (!data) {
        data = {
            windowsUniversalApiMap: JSON.parse((0, fs_1.readFileSync)(Path.join(paths_1.dataDir, 'manual/windowsUniversalApiMap.json'), 'utf8')),
            osReleaseDates: JSON.parse((0, fs_1.readFileSync)(Path.join(paths_1.dataDir, 'manual/osReleaseDates.json'), 'utf8')),
        };
    }
    const uaClientHintsPlatformVersions = [];
    if (osId.startsWith('windows')) {
        let version = osId.replace('windows-', '');
        if (!version.includes('-'))
            version += '-0';
        for (const [release, platform] of Object.entries(data.windowsUniversalApiMap)) {
            if (!release.startsWith(version))
                continue;
            uaClientHintsPlatformVersions.push(platform);
        }
    }
    else if (osId.startsWith('mac')) {
        for (const release of Object.keys(data.osReleaseDates)) {
            if (release !== osId && !release.startsWith(`${osId}-`))
                continue;
            const releaseVersion = release.replace(`mac-os-`, '');
            const parts = releaseVersion.split('-');
            uaClientHintsPlatformVersions.push(`${parts[0]}.${parts[1] ?? 0}.${parts[2] ?? 0}`);
        }
    }
    return uaClientHintsPlatformVersions;
}
//# sourceMappingURL=findUaClientHintsPlatformVersion.js.map