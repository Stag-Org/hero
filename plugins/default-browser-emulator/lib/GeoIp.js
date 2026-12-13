"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MmdbGeoIpResolver = void 0;
exports.getDefaultGeoIpResolver = getDefaultGeoIpResolver;
exports.isValidTimezoneId = isValidTimezoneId;
const Fs = require("fs");
const net_1 = require("net");
const mmdb_lib_1 = require("mmdb-lib");
const envUtils_1 = require("@stag-org/commons/lib/envUtils");
/**
 * Looks up IP addresses in a local MaxMind-format (.mmdb) city database, such as GeoLite2 City.
 * Nothing leaves the machine. The file is read on first use and read again when it changes on
 * disk, so a long-running process picks up a refreshed database.
 */
class MmdbGeoIpResolver {
    constructor(databasePath) {
        this.databasePath = databasePath;
        this.lastCheckedAt = 0;
    }
    async lookup(ip) {
        await this.load();
        let address = ip?.trim();
        // an IPv4 address written as IPv6 (::ffff:203.0.113.7)
        const mapped = address?.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
        if (mapped)
            address = mapped[1];
        const ipVersion = (0, net_1.isIP)(address);
        if (!ipVersion)
            return null;
        // an IPv4-only database has no place to look up an IPv6 address
        if (ipVersion === 6 && this.reader.metadata.ipVersion === 4)
            return null;
        const record = this.reader.get(address);
        if (!record)
            return null;
        return {
            timezoneId: record.location?.time_zone,
            countryCode: record.country?.iso_code ?? record.registered_country?.iso_code,
            latitude: record.location?.latitude,
            longitude: record.location?.longitude,
        };
    }
    async load() {
        const now = Date.now();
        if (this.reader && now - this.lastCheckedAt < MmdbGeoIpResolver.refreshCheckIntervalMs)
            return;
        this.loading ??= (async () => {
            try {
                const { mtimeMs } = await Fs.promises.stat(this.databasePath);
                if (!this.reader || mtimeMs !== this.loadedMtimeMs) {
                    this.reader = new mmdb_lib_1.Reader(await Fs.promises.readFile(this.databasePath));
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
                this.loading = null;
            }
        })();
        await this.loading;
    }
}
exports.MmdbGeoIpResolver = MmdbGeoIpResolver;
MmdbGeoIpResolver.refreshCheckIntervalMs = 5 * 60e3;
/**
 * The resolver the default emulator starts with: a local database at the path in ULX_GEOIP_DB, or
 * none when that variable is not set.
 */
function getDefaultGeoIpResolver() {
    const databasePath = (0, envUtils_1.parseEnvPath)(process.env.ULX_GEOIP_DB);
    if (!databasePath)
        return null;
    return new MmdbGeoIpResolver(databasePath);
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