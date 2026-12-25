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
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var _UlixeeHostsConfig_watchHandle;
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const dirUtils_1 = require("../lib/dirUtils");
const VersionUtils_1 = require("../lib/VersionUtils");
const utils_1 = require("../lib/utils");
const eventUtils_1 = require("../lib/eventUtils");
class UlixeeHostsConfig extends eventUtils_1.TypedEventEmitter {
    static get global() {
        return new UlixeeHostsConfig(Path.join((0, dirUtils_1.getDataDirectory)(), 'ulixee'));
    }
    get configPath() {
        return Path.join(this.directoryPath, 'hosts');
    }
    constructor(directoryPath) {
        super();
        this.directoryPath = directoryPath;
        this.hostByVersion = {};
        _UlixeeHostsConfig_watchHandle.set(this, void 0);
        if (!Fs.existsSync(this.configPath)) {
            Fs.mkdirSync(this.configPath, { recursive: true });
        }
        // not supported on linux!
        this.onEventListenerAdded = event => {
            if (event !== 'change')
                return;
            if (process.platform === 'win32' || process.platform === 'darwin') {
                __classPrivateFieldSet(this, _UlixeeHostsConfig_watchHandle, Fs.watch(this.configPath, { recursive: true, persistent: false }, this.reload.bind(this, true)), "f");
            }
            else {
                Fs.watchFile(this.configPath, { persistent: false }, this.reload.bind(this, true));
            }
        };
        this.reload();
    }
    /**
     * Registers the Core serving a version on this machine (or removes it, with host null). A token is
     * stored with it, so clients can connect without one in code; the file is then readable only by
     * this user.
     */
    setVersionHost(version, host, authToken) {
        if (!host) {
            delete this.hostByVersion[version];
        }
        else {
            // Ulixee Hero also stored require.resolve('@ulixee/cloud') here as cloudModulePath, so Ulixee
            // Desktop could start that Cloud again. This fork no longer uses Ulixee Cloud (see
            // docs/futures/cloud.md), so it's left out.
            this.hostByVersion[version] = {
                host,
                nodePath: process.execPath,
                ...(authToken ? { authToken } : {}),
            };
        }
        this.save(version);
    }
    hasHosts() {
        return Object.keys(this.hostByVersion).length > 0;
    }
    getVersionHost(version) {
        return this.getVersionHostConfig(version)?.host ?? null;
    }
    getVersionHostConfig(version) {
        if (this.hostByVersion[version])
            return this.hostByVersion[version];
        for (const [hostVersion, info] of Object.entries(this.hostByVersion)) {
            if ((0, VersionUtils_1.isSemverSatisfied)(version, hostVersion)) {
                return info;
            }
        }
        return null;
    }
    async checkLocalVersionHost(version, host) {
        if (!host?.startsWith('localhost'))
            return host;
        if (host?.startsWith('localhost')) {
            if (!(await (0, utils_1.isPortInUse)(host.slice(host.lastIndexOf(':') + 1)))) {
                this.setVersionHost(version, null);
                return null;
            }
        }
        return host;
    }
    reload(checkForChange = false) {
        const prev = checkForChange ? JSON.stringify(this.hostByVersion) : '';
        this.hostByVersion = {};
        for (const file of Fs.readdirSync(this.configPath)) {
            if (file.endsWith('.json')) {
                const versionPath = Path.join(this.configPath, file);
                const version = file.replace('.json', '');
                try {
                    this.hostByVersion[version] = JSON.parse(Fs.readFileSync(versionPath, 'utf8'));
                }
                catch { }
            }
        }
        if (checkForChange && prev !== JSON.stringify(this.hostByVersion)) {
            this.emit('change');
        }
    }
    save(version) {
        const versionPath = Path.join(this.configPath, `${version}.json`);
        const host = this.hostByVersion[version];
        if (!host) {
            try {
                Fs.unlinkSync(versionPath);
            }
            catch { }
        }
        else if (host.authToken) {
            // the token lets any process that reads it drive this user's Core
            Fs.writeFileSync(versionPath, JSON.stringify(host), { mode: 0o600 });
            Fs.chmodSync(versionPath, 0o600);
        }
        else {
            Fs.writeFileSync(versionPath, JSON.stringify(host));
        }
    }
}
_UlixeeHostsConfig_watchHandle = new WeakMap();
exports.default = UlixeeHostsConfig;
//# sourceMappingURL=hosts.js.map