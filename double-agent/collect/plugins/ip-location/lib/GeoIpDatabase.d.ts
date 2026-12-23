import { IIpLocation } from './compareLocation';
/**
 * A city database in MaxMind DB format, read once: MaxMind's GeoLite2-City, DB-IP's free city database (same layout,
 * no time zone), or the flat layout of the ip-location-db packages (country_code, longitude, timezone).
 */
export default class GeoIpDatabase {
    private readonly path;
    private reader;
    constructor(path: string);
    lookup(address: string): Promise<IIpLocation | null>;
}
