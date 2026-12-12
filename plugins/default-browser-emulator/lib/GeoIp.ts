import * as Fs from 'fs';
import { isIP } from 'net';
import { CityResponse, Reader } from 'mmdb-lib';
import { parseEnvPath } from '@stag-org/commons/lib/envUtils';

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
export class MmdbGeoIpResolver implements IGeoIpResolver {
  public static refreshCheckIntervalMs = 5 * 60e3;

  private reader: Reader<CityResponse>;
  private loadedMtimeMs: number;
  private lastCheckedAt = 0;
  private loading: Promise<void>;

  constructor(readonly databasePath: string) {}

  public async lookup(ip: string): Promise<IGeoIpLocation | null> {
    await this.load();

    let address = ip?.trim();
    // an IPv4 address written as IPv6 (::ffff:203.0.113.7)
    const mapped = address?.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) address = mapped[1];

    const ipVersion = isIP(address);
    if (!ipVersion) return null;
    // an IPv4-only database has no place to look up an IPv6 address
    if (ipVersion === 6 && this.reader.metadata.ipVersion === 4) return null;

    const record = this.reader.get(address);
    if (!record) return null;

    return {
      timezoneId: record.location?.time_zone,
      countryCode: record.country?.iso_code ?? record.registered_country?.iso_code,
      latitude: record.location?.latitude,
      longitude: record.location?.longitude,
    };
  }

  private async load(): Promise<void> {
    const now = Date.now();
    if (this.reader && now - this.lastCheckedAt < MmdbGeoIpResolver.refreshCheckIntervalMs) return;

    this.loading ??= (async () => {
      try {
        const { mtimeMs } = await Fs.promises.stat(this.databasePath);
        if (!this.reader || mtimeMs !== this.loadedMtimeMs) {
          this.reader = new Reader<CityResponse>(await Fs.promises.readFile(this.databasePath));
          this.loadedMtimeMs = mtimeMs;
        }
      } catch (error) {
        // keep serving the copy already in memory if a refresh fails
        if (!this.reader) throw error;
      } finally {
        this.lastCheckedAt = Date.now();
        this.loading = null;
      }
    })();
    await this.loading;
  }
}

/**
 * The resolver the default emulator starts with: a local database at the path in ULX_GEOIP_DB, or
 * none when that variable is not set.
 */
export function getDefaultGeoIpResolver(): IGeoIpResolver | null {
  const databasePath = parseEnvPath(process.env.ULX_GEOIP_DB);
  if (!databasePath) return null;
  return new MmdbGeoIpResolver(databasePath);
}

export function isValidTimezoneId(timezoneId: string): boolean {
  if (!timezoneId || typeof timezoneId !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezoneId }).format();
    return true;
  } catch {
    return false;
  }
}
