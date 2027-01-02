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
exports.Dns = void 0;
const moment_1 = __importDefault(require("moment"));
const net = __importStar(require("net"));
const dns_1 = require("dns");
const utils_1 = require("@stag-org/commons/lib/utils");
const DnsOverTlsSocket_1 = __importDefault(require("./DnsOverTlsSocket"));
class Dns {
    constructor(requestSession) {
        this.requestSession = requestSession;
        // Resolver settings and transport lifetime belong to this session.
        this.entries = new Map();
        this.socket = null;
        this.dnsSettings = {};
        if (requestSession) {
            for (const hook of requestSession.hooks) {
                hook.onDnsConfiguration?.(this.dnsSettings);
            }
        }
    }
    /** Returns null when every cached record has expired. */
    async lookupIp(host, retries = 3) {
        // if this is an upstream proxy requesting upstream lookup, don't resolve dns
        if (this.requestSession?.upstreamProxyUrl && !this.requestSession.upstreamProxyUseSystemDns)
            return host;
        if (host === 'localhost' || net.isIP(host))
            return host;
        // a url's hostname has brackets around an IPv6 address
        const ipv6 = host.match(/^\[(.*)\]$/)?.[1];
        if (ipv6 && net.isIPv6(ipv6))
            return ipv6;
        try {
            // get cached (or in process resolver)
            const cachedRecord = await this.getNextCachedARecord(host);
            if (cachedRecord)
                return cachedRecord;
        }
        catch (error) {
            if (retries === 0)
                throw error;
            // if the cache lookup failed, likely because another lookup failed... try again
            return this.lookupIp(host, retries - 1);
        }
        // if not found in cache, perform dns lookup
        let lookupError;
        try {
            if (this.dnsSettings.dnsOverTlsConnection) {
                const dnsEntry = await this.lookupDnsEntry(host);
                const ip = this.nextIp(dnsEntry) ?? dnsEntry.aRecords[0]?.ip;
                if (ip)
                    return ip;
            }
        }
        catch (error) {
            lookupError = error;
        }
        // try to resolve using system interface
        try {
            const dnsEntry = await this.systemLookup(host);
            return this.nextIp(dnsEntry);
        }
        catch (error) {
            // throw the DNS-over-TLS error if there was one (else this one)
            throw lookupError ?? error;
        }
    }
    close() {
        this.entries.clear();
        this.socket?.close();
        this.socket = null;
        this.requestSession = null;
    }
    async systemLookup(host) {
        const dnsEntry = (0, utils_1.createPromise)(10e3);
        void this.doSystemLookup(host, dnsEntry).then(() => null);
        return await dnsEntry.promise;
    }
    async doSystemLookup(host, dnsEntry) {
        try {
            this.cacheLookup(host, dnsEntry);
            const lookupAddresses = await dns_1.promises.lookup(host.split(':')[0], {
                all: true,
                family: 4,
            });
            const entry = {
                aRecords: lookupAddresses.map(x => ({
                    expiry: (0, moment_1.default)().add(10, 'minutes').toDate(),
                    ip: x.address,
                })),
            };
            dnsEntry.resolve(entry);
        }
        catch (error) {
            dnsEntry.reject(error);
        }
    }
    async lookupDnsEntry(host) {
        const existing = this.entries.get(host);
        if (existing && !existing.isResolved)
            return existing.promise;
        this.socket ??= new DnsOverTlsSocket_1.default(this.dnsSettings, 
        // DNS-over-TLS settings come from the session's hooks, so the session is set here
        this.requestSession, () => (this.socket = null));
        const socket = this.socket;
        const dnsEntry = (0, utils_1.createPromise)(10e3);
        // don't wait for promise... allow timeout
        void this.doLookupDnsOverTls(socket, host, dnsEntry).then(() => null);
        return await dnsEntry.promise;
    }
    async doLookupDnsOverTls(socket, host, dnsEntry) {
        try {
            this.cacheLookup(host, dnsEntry);
            const response = await socket.lookupARecords(host);
            const entry = {
                aRecords: response.answers
                    .filter(x => x.type === 'A') // gives non-query records sometimes
                    .map(x => ({
                    ip: x.data,
                    expiry: (0, moment_1.default)().add(x.ttl, 'seconds').toDate(),
                })),
            };
            dnsEntry.resolve(entry);
        }
        catch (error) {
            dnsEntry.reject(error);
        }
    }
    nextIp(dnsEntry) {
        // implement rotating
        for (let i = 0; i < dnsEntry.aRecords.length; i += 1) {
            const record = dnsEntry.aRecords[i];
            if (record.expiry > new Date()) {
                // move record to back
                dnsEntry.aRecords.splice(i, 1);
                dnsEntry.aRecords.push(record);
                return record.ip;
            }
        }
        return null;
    }
    async getNextCachedARecord(name) {
        const cached = await (Dns.dnsEntries.get(name) ?? this.entries.get(name))?.promise;
        if (cached?.aRecords?.length) {
            return this.nextIp(cached);
        }
        return null;
    }
    /**
     * Shares a lookup in progress within this session, and forgets it once it fails, timeouts
     * included: a cached rejection would fail that host until session shutdown (#211).
     */
    cacheLookup(host, dnsEntry) {
        this.entries.set(host, dnsEntry);
        dnsEntry.promise.catch(() => {
            if (this.entries.get(host) === dnsEntry)
                this.entries.delete(host);
        });
    }
}
exports.Dns = Dns;
/** Explicit host overrides, shared with test fixtures and embedders. */
Dns.dnsEntries = new Map();
//# sourceMappingURL=Dns.js.map