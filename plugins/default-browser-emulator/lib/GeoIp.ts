import * as Fs from 'fs';
import { isIP } from 'net';
import { AsnResponse, CityResponse, Reader, Response } from 'mmdb-lib';
import { isHostingNetwork } from './HostingNetworks';
import { parseEnvPath } from '@stag-org/commons/lib/envUtils';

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
export class MmdbGeoIpResolver implements IGeoIpResolver {
  public static refreshCheckIntervalMs = 5 * 60e3;

  private readonly cityDatabase?: MmdbFile<CityResponse>;
  private readonly asnDatabase?: MmdbFile<AsnResponse>;

  /**
   * @param databasePath path of a city database (may be null when only an ASN database is given)
   * @param options.asnDatabasePath path of an ASN database
   */
  constructor(
    readonly databasePath: string | null | undefined,
    options: { asnDatabasePath?: string } = {},
  ) {
    if (databasePath) this.cityDatabase = new MmdbFile(databasePath);
    if (options.asnDatabasePath) this.asnDatabase = new MmdbFile(options.asnDatabasePath);
  }

  public async lookup(ip: string): Promise<IGeoIpLocation | null> {
    let address = ip?.trim();
    // an IPv4 address written as IPv6 (::ffff:203.0.113.7)
    const mapped = address?.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) address = mapped[1];

    if (!address || !isIP(address)) return null;

    const [record, asnRecord] = await Promise.all([
      this.cityDatabase?.get(address),
      this.asnDatabase?.get(address),
    ]);
    if (!record && !asnRecord) return null;

    const location: IGeoIpLocation = {
      timezoneId: record?.location?.time_zone,
      countryCode: record?.country?.iso_code ?? record?.registered_country?.iso_code,
      latitude: record?.location?.latitude,
      longitude: record?.location?.longitude,
    };
    if (asnRecord) {
      location.asn = asnRecord.autonomous_system_number;
      location.asOrganization = asnRecord.autonomous_system_organization;
      location.isHostingNetwork = isHostingNetwork(location.asn, location.asOrganization);
    }
    return location;
  }
}

class MmdbFile<T extends Response> {
  private reader?: Reader<T>;
  private loadedMtimeMs?: number;
  private lastCheckedAt = 0;
  private loading?: Promise<void>;

  constructor(readonly path: string) {}

  public async get(address: string): Promise<T | null> {
    const reader = await this.load();
    // an IPv4-only database has no place to look up an IPv6 address
    if (isIP(address) === 6 && reader.metadata.ipVersion === 4) return null;
    return reader.get(address);
  }

  private async load(): Promise<Reader<T>> {
    const now = Date.now();
    if (this.reader && now - this.lastCheckedAt < MmdbGeoIpResolver.refreshCheckIntervalMs) {
      return this.reader;
    }

    this.loading ??= (async () => {
      try {
        const { mtimeMs } = await Fs.promises.stat(this.path);
        if (!this.reader || mtimeMs !== this.loadedMtimeMs) {
          this.reader = new Reader<T>(await Fs.promises.readFile(this.path));
          this.loadedMtimeMs = mtimeMs;
        }
      } catch (error) {
        // keep serving the copy already in memory if a refresh fails
        if (!this.reader) throw error;
      } finally {
        this.lastCheckedAt = Date.now();
        this.loading = undefined;
      }
    })();
    await this.loading;
    // the first load throws instead of leaving no reader
    if (!this.reader) throw new Error(`Could not load ${this.path}`);
    return this.reader;
  }
}

/**
 * The resolver the default emulator starts with: local databases at the paths in ULX_GEOIP_DB (city)
 * and ULX_GEOIP_ASN_DB (networks), or none when neither variable is set.
 */
export function getDefaultGeoIpResolver(): IGeoIpResolver | null {
  const databasePath = parseEnvPath(process.env.ULX_GEOIP_DB);
  const asnDatabasePath = parseEnvPath(process.env.ULX_GEOIP_ASN_DB);
  if (!databasePath && !asnDatabasePath) return null;
  return new MmdbGeoIpResolver(databasePath, { asnDatabasePath });
}

export function isValidTimezoneId(timezoneId: string | undefined): timezoneId is string {
  if (!timezoneId || typeof timezoneId !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezoneId }).format();
    return true;
  } catch {
    return false;
  }
}
