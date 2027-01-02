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
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var _UlixeeHostsConfig_watchHandle, _UlixeeHostsConfig_lastDiskState;
Object.defineProperty(exports, "__esModule", { value: true });
const node_events_1 = require("node:events");
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const dirUtils_1 = require("../lib/dirUtils");
const VersionUtils_1 = require("../lib/VersionUtils");
const utils_1 = require("../lib/utils");
const eventUtils_1 = require("../lib/eventUtils");
class UlixeeHostsConfig extends eventUtils_1.TypedEventEmitter {
    static get global() {
        const path = Path.join((0, dirUtils_1.getDataDirectory)(), 'ulixee');
        if (this.current?.directoryPath !== path)
            this.current = new UlixeeHostsConfig(path);
        else if (!__classPrivateFieldGet(this.current, _UlixeeHostsConfig_watchHandle, "f"))
            this.current.reload();
        return this.current;
    }
    get configPath() {
        return Path.join(this.directoryPath, 'hosts');
    }
    constructor(directoryPath) {
        super();
        this.directoryPath = directoryPath;
        this.hostByVersion = {};
        _UlixeeHostsConfig_watchHandle.set(this, void 0);
        _UlixeeHostsConfig_lastDiskState.set(this, void 0);
        if (!Fs.existsSync(this.configPath)) {
            Fs.mkdirSync(this.configPath, { recursive: true });
        }
        // Version files are direct children. Watching the directory catches in-place
        // writes on Linux too, where stat polling the directory misses them.
        this.onEventListenerAdded = event => {
            if (event !== 'change' || __classPrivateFieldGet(this, _UlixeeHostsConfig_watchHandle, "f"))
                return;
            __classPrivateFieldSet(this, _UlixeeHostsConfig_watchHandle, Fs.watch(this.configPath, { persistent: false }, () => this.reload(true)), "f");
        };
        node_events_1.EventEmitter.prototype.on.call(this, 'removeListener', (event) => {
            if (event !== 'change' || this.listenerCount('change'))
                return;
            __classPrivateFieldGet(this, _UlixeeHostsConfig_watchHandle, "f")?.close();
            __classPrivateFieldSet(this, _UlixeeHostsConfig_watchHandle, undefined, "f");
        });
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
        const hosts = {};
        for (const file of Fs.readdirSync(this.configPath)) {
            if (file.endsWith('.json')) {
                const versionPath = Path.join(this.configPath, file);
                const version = file.replace('.json', '');
                try {
                    hosts[version] = JSON.parse(Fs.readFileSync(versionPath, 'utf8'));
                }
                catch { }
            }
        }
        const diskState = JSON.stringify(hosts);
        if (__classPrivateFieldGet(this, _UlixeeHostsConfig_lastDiskState, "f") === diskState)
            return;
        __classPrivateFieldSet(this, _UlixeeHostsConfig_lastDiskState, diskState, "f");
        this.hostByVersion = hosts;
        if (checkForChange && prev !== diskState) {
            this.emit('change');
        }
    }
    save(version) {
        __classPrivateFieldSet(this, _UlixeeHostsConfig_lastDiskState, undefined, "f");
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
_UlixeeHostsConfig_watchHandle = new WeakMap(), _UlixeeHostsConfig_lastDiskState = new WeakMap();
exports.default = UlixeeHostsConfig;
//# sourceMappingURL=hosts.js.map