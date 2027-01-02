import * as Fs from 'fs';
import { isIP } from 'net';
import { CityResponse, Reader } from 'mmdb-lib';
import { IIpLocation } from './compareLocation';

/**
 * A city database in MaxMind DB format, read once: MaxMind's GeoLite2-City, DB-IP's free city database (same layout,
 * no time zone), or the flat layout of the ip-location-db packages (country_code, longitude, timezone).
 */
export default class GeoIpDatabase {
  private reader?: Promise<Reader<CityResponse>>;

  constructor(private readonly path: string) {}

  public async lookup(address: string): Promise<IIpLocation | null> {
    if (!isIP(address)) return null;
    this.reader ??= Fs.promises
      .readFile(this.path)
      .then(x => new Reader<CityResponse>(x))
      .catch(error => {
        this.reader = undefined;
        throw error;
      });
    const reader = await this.reader;
    // an IPv4-only database has no place to look up an IPv6 address
    if (isIP(address) === 6 && reader.metadata.ipVersion === 4) return null;
    const record = reader.get(address) as CityResponse & IFlatRecord;
    if (!record) return null;
    return {
      timeZone: record.location?.time_zone || record.timezone || undefined,
      longitude: record.location?.longitude ?? record.longitude,
      countryCode:
        record.country?.iso_code ?? record.registered_country?.iso_code ?? record.country_code,
    };
  }
}

interface IFlatRecord {
  country_code?: string;
  longitude?: number;
  timezone?: string;
}
