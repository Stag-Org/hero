import { Reader } from 'mmdb-lib';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { MmdbGeoIpResolver, getDefaultGeoIpResolver, isValidTimezoneId } from '../lib/GeoIp';
import { isHostingNetwork } from '../lib/HostingNetworks';
import buildMmdb from './helpers/buildMmdb';

let tmpDir: string;
let databasePath: string;
let asnDatabasePath: string;
const originalRefreshInterval = MmdbGeoIpResolver.refreshCheckIntervalMs;

const tokyo = {
  country: { iso_code: 'JP' },
  location: { latitude: 35.6895, longitude: 139.6917, time_zone: 'Asia/Tokyo' },
};
const oregon = {
  country: { iso_code: 'US' },
  location: { latitude: 45.8399, longitude: -119.7006, time_zone: 'America/Los_Angeles' },
};
const buenosAires = {
  registered_country: { iso_code: 'AR' },
  location: {
    latitude: -34.6037,
    longitude: -58.3816,
    time_zone: 'America/Argentina/Buenos_Aires',
  },
};

beforeAll(() => {
  tmpDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'geoip-test-'));
  databasePath = Path.join(tmpDir, 'city.mmdb');
  Fs.writeFileSync(
    databasePath,
    buildMmdb([
      { cidr: '203.0.113.0/24', record: tokyo },
      { cidr: '198.51.100.0/25', record: oregon },
      { cidr: '2001:db8:1234::/48', record: buenosAires },
      { cidr: '192.0.2.0/24', record: { country: { iso_code: 'US' } } },
    ]),
  );
  asnDatabasePath = Path.join(tmpDir, 'asn.mmdb');
  Fs.writeFileSync(
    asnDatabasePath,
    buildMmdb(
      [
        {
          cidr: '203.0.113.0/24',
          record: { autonomous_system_number: 16509, autonomous_system_organization: 'AMAZON-02' },
        },
        {
          cidr: '198.51.100.0/25',
          record: {
            autonomous_system_number: 7922,
            autonomous_system_organization: 'COMCAST-7922',
          },
        },
        {
          cidr: '198.51.100.128/25',
          record: {
            autonomous_system_number: 64500,
            autonomous_system_organization: 'Example Hosting Ltd',
          },
        },
      ],
      { databaseType: 'GeoLite2-ASN' },
    ),
  );
});

beforeEach(() => {
  vi.stubEnv('ULX_GEOIP_DB', undefined);
  vi.stubEnv('ULX_GEOIP_ASN_DB', undefined);
});
afterEach(() => {
  MmdbGeoIpResolver.refreshCheckIntervalMs = originalRefreshInterval;
  vi.unstubAllEnvs();
});

afterAll(() => {
  Fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('MmdbGeoIpResolver', () => {
  it('finds the timezone, country and coordinates of an IPv4 address', async () => {
    const resolver = new MmdbGeoIpResolver(databasePath);
    await expect(resolver.lookup('203.0.113.7')).resolves.toEqual({
      timezoneId: 'Asia/Tokyo',
      countryCode: 'JP',
      latitude: 35.6895,
      longitude: 139.6917,
    });
    await expect(resolver.lookup('198.51.100.9')).resolves.toMatchObject({
      timezoneId: 'America/Los_Angeles',
      countryCode: 'US',
    });
  });

  it('finds an IPv6 address', async () => {
    const resolver = new MmdbGeoIpResolver(databasePath);
    await expect(resolver.lookup('2001:db8:1234:5::1')).resolves.toMatchObject({
      timezoneId: 'America/Argentina/Buenos_Aires',
      countryCode: 'AR',
    });
  });

  it('accepts surrounding whitespace and IPv4 addresses written as IPv6', async () => {
    const resolver = new MmdbGeoIpResolver(databasePath);
    await expect(resolver.lookup('203.0.113.7\n')).resolves.toMatchObject({
      timezoneId: 'Asia/Tokyo',
    });
    await expect(resolver.lookup('::ffff:203.0.113.7')).resolves.toMatchObject({
      timezoneId: 'Asia/Tokyo',
    });
  });

  it('returns null for an address that is not in the database or is not an IP', async () => {
    const resolver = new MmdbGeoIpResolver(databasePath);
    await expect(resolver.lookup('198.51.100.200')).resolves.toBeNull();
    await expect(resolver.lookup('8.8.8.8')).resolves.toBeNull();
    await expect(resolver.lookup('not an ip')).resolves.toBeNull();
    await expect(resolver.lookup(undefined as unknown as string)).resolves.toBeNull();
  });

  it('returns a location without a timezone when the record has none', async () => {
    const resolver = new MmdbGeoIpResolver(databasePath);
    await expect(resolver.lookup('192.0.2.1')).resolves.toEqual({
      timezoneId: undefined,
      countryCode: 'US',
      latitude: undefined,
      longitude: undefined,
    });
  });

  it('does not look up IPv6 addresses in an IPv4-only database', async () => {
    const v4Path = Path.join(tmpDir, 'v4.mmdb');
    Fs.writeFileSync(
      v4Path,
      buildMmdb([{ cidr: '203.0.113.0/24', record: tokyo }], { ipVersion: 4 }),
    );
    const resolver = new MmdbGeoIpResolver(v4Path);
    await expect(resolver.lookup('203.0.113.7')).resolves.toMatchObject({
      timezoneId: 'Asia/Tokyo',
    });
    await expect(resolver.lookup('2001:db8:1234:5::1')).resolves.toBeNull();
  });

  it('rejects when the database file is missing', async () => {
    const resolver = new MmdbGeoIpResolver(Path.join(tmpDir, 'missing.mmdb'));
    await expect(resolver.lookup('203.0.113.7')).rejects.toThrow(/ENOENT/);
  });

  it('reads the database again after it changes on disk', async () => {
    MmdbGeoIpResolver.refreshCheckIntervalMs = 0;
    const refreshedPath = Path.join(tmpDir, 'refreshed.mmdb');
    Fs.writeFileSync(refreshedPath, buildMmdb([{ cidr: '203.0.113.0/24', record: tokyo }]));
    const resolver = new MmdbGeoIpResolver(refreshedPath);
    await expect(resolver.lookup('203.0.113.7')).resolves.toMatchObject({
      timezoneId: 'Asia/Tokyo',
    });

    Fs.writeFileSync(refreshedPath, buildMmdb([{ cidr: '203.0.113.0/24', record: oregon }]));
    const later = new Date(Date.now() + 60e3);
    Fs.utimesSync(refreshedPath, later, later);
    await expect(resolver.lookup('203.0.113.7')).resolves.toMatchObject({
      timezoneId: 'America/Los_Angeles',
    });

    // a failed refresh keeps the copy that is already loaded
    Fs.rmSync(refreshedPath);
    await expect(resolver.lookup('203.0.113.7')).resolves.toMatchObject({
      timezoneId: 'America/Los_Angeles',
    });
  });
});

describe('MmdbGeoIpResolver with an ASN database', () => {
  it('adds the network and whether it is a hosting network', async () => {
    const resolver = new MmdbGeoIpResolver(databasePath, { asnDatabasePath });
    await expect(resolver.lookup('203.0.113.7')).resolves.toEqual({
      timezoneId: 'Asia/Tokyo',
      countryCode: 'JP',
      latitude: 35.6895,
      longitude: 139.6917,
      asn: 16509,
      asOrganization: 'AMAZON-02',
      isHostingNetwork: true,
    });
    await expect(resolver.lookup('198.51.100.9')).resolves.toMatchObject({
      countryCode: 'US',
      asn: 7922,
      isHostingNetwork: false,
    });
    // only in the ASN database
    await expect(resolver.lookup('198.51.100.200')).resolves.toMatchObject({
      countryCode: undefined,
      asn: 64500,
      isHostingNetwork: true,
    });
  });

  it('works with an ASN database alone', async () => {
    const resolver = new MmdbGeoIpResolver(null, { asnDatabasePath });
    await expect(resolver.lookup('198.51.100.9')).resolves.toMatchObject({
      timezoneId: undefined,
      asn: 7922,
      isHostingNetwork: false,
    });
  });
});

describe('isHostingNetwork', () => {
  it('knows the large clouds by number and hosting companies by name', () => {
    expect(isHostingNetwork(16509, 'AMAZON-02')).toBe(true);
    expect(isHostingNetwork(14061, 'DIGITALOCEAN-ASN')).toBe(true);
    expect(isHostingNetwork(64512, 'Some Cloud Services GmbH')).toBe(true);
    expect(isHostingNetwork(64512, 'Example Data Center LLC')).toBe(true);
    expect(isHostingNetwork(7922, 'COMCAST-7922')).toBe(false);
    expect(isHostingNetwork(3320, 'Deutsche Telekom AG')).toBe(false);
    expect(isHostingNetwork(21928, 'T-MOBILE-AS21928')).toBe(false);
    expect(isHostingNetwork(undefined, undefined)).toBe(false);
  });
});

describe('getDefaultGeoIpResolver', () => {
  it('reads networks from ULX_GEOIP_ASN_DB', async () => {
    process.env.ULX_GEOIP_ASN_DB = asnDatabasePath;
    const resolver = getDefaultGeoIpResolver();
    await expect(resolver!.lookup('203.0.113.7')).resolves.toMatchObject({ asn: 16509 });
  });

  it('is off unless ULX_GEOIP_DB is set', () => {
    expect(getDefaultGeoIpResolver()).toBeNull();
    process.env.ULX_GEOIP_DB = databasePath;
    const resolver = getDefaultGeoIpResolver();
    expect(resolver).toBeInstanceOf(MmdbGeoIpResolver);
    expect((resolver as MmdbGeoIpResolver).databasePath).toBe(databasePath);
  });
});

describe('isValidTimezoneId', () => {
  it('accepts IANA timezone names only', () => {
    expect(isValidTimezoneId('America/Los_Angeles')).toBe(true);
    expect(isValidTimezoneId('UTC')).toBe(true);
    expect(isValidTimezoneId('Mars/Olympus_Mons')).toBe(false);
    expect(isValidTimezoneId('')).toBe(false);
    expect(isValidTimezoneId(undefined)).toBe(false);
  });
});

test('the most specific IPv4 fixture record wins, including a default route', () => {
  const networks = [
    { cidr: '192.0.2.0/24', record: { id: 2 } },
    { cidr: '192.0.0.0/8', record: { id: 1 } },
    { cidr: '0.0.0.0/0', record: { id: 0 } },
  ];
  for (const list of [networks, [...networks].reverse()]) {
    const db = new Reader(buildMmdb(list, { ipVersion: 4 }));
    expect(db.get('192.0.2.1')).toEqual({ id: 2 });
    expect(db.get('192.1.2.1')).toEqual({ id: 1 });
    expect(db.get('203.0.113.2')).toEqual({ id: 0 });
    expect(db.get('10.0.0.1')).toEqual({ id: 0 });
  }
});
