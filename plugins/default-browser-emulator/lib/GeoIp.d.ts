export interface IGeoIpLocation {
    /** IANA timezone name (eg, America/Chicago). */
    timezoneId?: string;
    /** ISO 3166-1 alpha-2 country code (eg, US). */
    countryCode?: string;
    latitude?: number;
    longitude?: number;
    /** Autonomous system number of the network the IP belongs to. */
    asn?: number;
    /** Name of the organization that runs that network. */
    asOrganization?: string;
    /** True when the network is a hosting or cloud provider's rather than a consumer ISP's or carrier's. */
    isHostingNetwork?: boolean;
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
 * Looks up IP addresses in local MaxMind-format (.mmdb) databases: a city database, such as GeoLite2
 * City, for the timezone, country and position, and optionally an ASN database, such as GeoLite2 ASN,
 * for the network the address belongs to. Nothing leaves the machine. Each file is read on first use
 * and read again when it changes on disk, so a long-running process picks up a refreshed database.
 */
export declare class MmdbGeoIpResolver implements IGeoIpResolver {
    readonly databasePath: string | null | undefined;
    static refreshCheckIntervalMs: number;
    private readonly cityDatabase?;
    private readonly asnDatabase?;
    /**
     * @param databasePath path of a city database (may be null when only an ASN database is given)
     * @param options.asnDatabasePath path of an ASN database
     */
    constructor(databasePath: string | null | undefined, options?: {
        asnDatabasePath?: string;
    });
    lookup(ip: string): Promise<IGeoIpLocation | null>;
}
/**
 * The resolver the default emulator starts with: local databases at the paths in ULX_GEOIP_DB (city)
 * and ULX_GEOIP_ASN_DB (networks), or none when neither variable is set.
 */
export declare function getDefaultGeoIpResolver(): IGeoIpResolver | null;
export declare function isValidTimezoneId(timezoneId: string | undefined): timezoneId is string;
