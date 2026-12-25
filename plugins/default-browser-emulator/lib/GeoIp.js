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
exports.MmdbGeoIpResolver = void 0;
exports.getDefaultGeoIpResolver = getDefaultGeoIpResolver;
exports.isValidTimezoneId = isValidTimezoneId;
const Fs = __importStar(require("fs"));
const net_1 = require("net");
const mmdb_lib_1 = require("mmdb-lib");
const HostingNetworks_1 = require("./HostingNetworks");
const envUtils_1 = require("@stag-org/commons/lib/envUtils");
/**
 * Looks up IP addresses in local MaxMind-format (.mmdb) databases: a city database, such as GeoLite2
 * City, for the timezone, country and position, and optionally an ASN database, such as GeoLite2 ASN,
 * for the network the address belongs to. Nothing leaves the machine. Each file is read on first use
 * and read again when it changes on disk, so a long-running process picks up a refreshed database.
 */
class MmdbGeoIpResolver {
    /**
     * @param databasePath path of a city database (may be null when only an ASN database is given)
     * @param options.asnDatabasePath path of an ASN database
     */
    constructor(databasePath, options = {}) {
        this.databasePath = databasePath;
        if (databasePath)
            this.cityDatabase = new MmdbFile(databasePath);
        if (options.asnDatabasePath)
            this.asnDatabase = new MmdbFile(options.asnDatabasePath);
    }
    async lookup(ip) {
        let address = ip?.trim();
        // an IPv4 address written as IPv6 (::ffff:203.0.113.7)
        const mapped = address?.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
        if (mapped)
            address = mapped[1];
        if (!address || !(0, net_1.isIP)(address))
            return null;
        const [record, asnRecord] = await Promise.all([
            this.cityDatabase?.get(address),
            this.asnDatabase?.get(address),
        ]);
        if (!record && !asnRecord)
            return null;
        const location = {
            timezoneId: record?.location?.time_zone,
            countryCode: record?.country?.iso_code ?? record?.registered_country?.iso_code,
            latitude: record?.location?.latitude,
            longitude: record?.location?.longitude,
        };
        if (asnRecord) {
            location.asn = asnRecord.autonomous_system_number;
            location.asOrganization = asnRecord.autonomous_system_organization;
            location.isHostingNetwork = (0, HostingNetworks_1.isHostingNetwork)(location.asn, location.asOrganization);
        }
        return location;
    }
}
exports.MmdbGeoIpResolver = MmdbGeoIpResolver;
MmdbGeoIpResolver.refreshCheckIntervalMs = 5 * 60e3;
class MmdbFile {
    constructor(path) {
        this.path = path;
        this.lastCheckedAt = 0;
    }
    async get(address) {
        const reader = await this.load();
        // an IPv4-only database has no place to look up an IPv6 address
        if ((0, net_1.isIP)(address) === 6 && reader.metadata.ipVersion === 4)
            return null;
        return reader.get(address);
    }
    async load() {
        const now = Date.now();
        if (this.reader && now - this.lastCheckedAt < MmdbGeoIpResolver.refreshCheckIntervalMs) {
            return this.reader;
        }
        this.loading ??= (async () => {
            try {
                const { mtimeMs } = await Fs.promises.stat(this.path);
                if (!this.reader || mtimeMs !== this.loadedMtimeMs) {
                    this.reader = new mmdb_lib_1.Reader(await Fs.promises.readFile(this.path));
                    this.loadedMtimeMs = mtimeMs;
                }
            }
            catch (error) {
                // keep serving the copy already in memory if a refresh fails
                if (!this.reader)
                    throw error;
            }
            finally {
                this.lastCheckedAt = Date.now();
                this.loading = undefined;
            }
        })();
        await this.loading;
        // the first load throws instead of leaving no reader
        if (!this.reader)
            throw new Error(`Could not load ${this.path}`);
        return this.reader;
    }
}
/**
 * The resolver the default emulator starts with: local databases at the paths in ULX_GEOIP_DB (city)
 * and ULX_GEOIP_ASN_DB (networks), or none when neither variable is set.
 */
function getDefaultGeoIpResolver() {
    const databasePath = (0, envUtils_1.parseEnvPath)(process.env.ULX_GEOIP_DB);
    const asnDatabasePath = (0, envUtils_1.parseEnvPath)(process.env.ULX_GEOIP_ASN_DB);
    if (!databasePath && !asnDatabasePath)
        return null;
    return new MmdbGeoIpResolver(databasePath, { asnDatabasePath });
}
function isValidTimezoneId(timezoneId) {
    if (!timezoneId || typeof timezoneId !== 'string')
        return false;
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: timezoneId }).format();
        return true;
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=GeoIp.js.map