"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const net_1 = require("net");
const mmdb_lib_1 = require("mmdb-lib");
/**
 * A city database in MaxMind DB format, read once: MaxMind's GeoLite2-City, DB-IP's free city database (same layout,
 * no time zone), or the flat layout of the ip-location-db packages (country_code, longitude, timezone).
 */
class GeoIpDatabase {
    constructor(path) {
        this.path = path;
    }
    async lookup(address) {
        if (!(0, net_1.isIP)(address))
            return null;
        this.reader ??= Fs.promises.readFile(this.path).then(x => new mmdb_lib_1.Reader(x));
        const reader = await this.reader;
        // an IPv4-only database has no place to look up an IPv6 address
        if ((0, net_1.isIP)(address) === 6 && reader.metadata.ipVersion === 4)
            return null;
        const record = reader.get(address);
        if (!record)
            return null;
        return {
            timeZone: record.location?.time_zone || record.timezone || undefined,
            longitude: record.location?.longitude ?? record.longitude,
            countryCode: record.country?.iso_code ?? record.registered_country?.iso_code ?? record.country_code,
        };
    }
}
exports.default = GeoIpDatabase;
//# sourceMappingURL=GeoIpDatabase.js.map