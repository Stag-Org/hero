export interface IGeoIpLocation {
    /** IANA timezone name (eg, America/Chicago). */
    timezoneId?: string;
    /** ISO 3166-1 alpha-2 country code (eg, US). */
    countryCode?: string;
    latitude?: number;
    longitude?: number;
}
/**
 * Tells the emulator where an IP address is. The default emulator uses it to give a session the
 * timezone of the IP address that websites see (the upstream proxy's exit IP, or the host's public
 * IP when there is no proxy).
 */
export interface IGeoIpResolver {
    lookup(ip: string): Promise<IGeoIpLocation | null> | IGeoIpLocation | null;
}
/**
 * Looks up IP addresses in a local MaxMind-format (.mmdb) city database, such as GeoLite2 City.
 * Nothing leaves the machine. The file is read on first use and read again when it changes on
 * disk, so a long-running process picks up a refreshed database.
 */
export declare class MmdbGeoIpResolver implements IGeoIpResolver {
    readonly databasePath: string;
    static refreshCheckIntervalMs: number;
    private reader;
    private loadedMtimeMs;
    private lastCheckedAt;
    private loading;
    constructor(databasePath: string);
    lookup(ip: string): Promise<IGeoIpLocation | null>;
    private load;
}
/**
 * The resolver the default emulator starts with: a local database at the path in ULX_GEOIP_DB, or
 * none when that variable is not set.
 */
export declare function getDefaultGeoIpResolver(): IGeoIpResolver | null;
export declare function isValidTimezoneId(timezoneId: string): boolean;
