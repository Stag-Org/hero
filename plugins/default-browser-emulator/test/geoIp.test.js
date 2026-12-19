"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const GeoIp_1 = require("../lib/GeoIp");
const HostingNetworks_1 = require("../lib/HostingNetworks");
const buildMmdb_1 = require("./helpers/buildMmdb");
let tmpDir;
let databasePath;
let asnDatabasePath;
const originalRefreshInterval = GeoIp_1.MmdbGeoIpResolver.refreshCheckIntervalMs;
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
    Fs.writeFileSync(databasePath, (0, buildMmdb_1.default)([
        { cidr: '203.0.113.0/24', record: tokyo },
        { cidr: '198.51.100.0/25', record: oregon },
        { cidr: '2001:db8:1234::/48', record: buenosAires },
        { cidr: '192.0.2.0/24', record: { country: { iso_code: 'US' } } },
    ]));
    asnDatabasePath = Path.join(tmpDir, 'asn.mmdb');
    Fs.writeFileSync(asnDatabasePath, (0, buildMmdb_1.default)([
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
    ], { databaseType: 'GeoLite2-ASN' }));
});
afterEach(() => {
    GeoIp_1.MmdbGeoIpResolver.refreshCheckIntervalMs = originalRefreshInterval;
    delete process.env.ULX_GEOIP_DB;
    delete process.env.ULX_GEOIP_ASN_DB;
});
afterAll(() => {
    Fs.rmSync(tmpDir, { recursive: true, force: true });
});
describe('MmdbGeoIpResolver', () => {
    it('finds the timezone, country and coordinates of an IPv4 address', async () => {
        const resolver = new GeoIp_1.MmdbGeoIpResolver(databasePath);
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
        const resolver = new GeoIp_1.MmdbGeoIpResolver(databasePath);
        await expect(resolver.lookup('2001:db8:1234:5::1')).resolves.toMatchObject({
            timezoneId: 'America/Argentina/Buenos_Aires',
            countryCode: 'AR',
        });
    });
    it('accepts surrounding whitespace and IPv4 addresses written as IPv6', async () => {
        const resolver = new GeoIp_1.MmdbGeoIpResolver(databasePath);
        await expect(resolver.lookup('203.0.113.7\n')).resolves.toMatchObject({
            timezoneId: 'Asia/Tokyo',
        });
        await expect(resolver.lookup('::ffff:203.0.113.7')).resolves.toMatchObject({
            timezoneId: 'Asia/Tokyo',
        });
    });
    it('returns null for an address that is not in the database or is not an IP', async () => {
        const resolver = new GeoIp_1.MmdbGeoIpResolver(databasePath);
        await expect(resolver.lookup('198.51.100.200')).resolves.toBeNull();
        await expect(resolver.lookup('8.8.8.8')).resolves.toBeNull();
        await expect(resolver.lookup('not an ip')).resolves.toBeNull();
        await expect(resolver.lookup(undefined)).resolves.toBeNull();
    });
    it('returns a location without a timezone when the record has none', async () => {
        const resolver = new GeoIp_1.MmdbGeoIpResolver(databasePath);
        await expect(resolver.lookup('192.0.2.1')).resolves.toEqual({
            timezoneId: undefined,
            countryCode: 'US',
            latitude: undefined,
            longitude: undefined,
        });
    });
    it('does not look up IPv6 addresses in an IPv4-only database', async () => {
        const v4Path = Path.join(tmpDir, 'v4.mmdb');
        Fs.writeFileSync(v4Path, (0, buildMmdb_1.default)([{ cidr: '203.0.113.0/24', record: tokyo }], { ipVersion: 4 }));
        const resolver = new GeoIp_1.MmdbGeoIpResolver(v4Path);
        await expect(resolver.lookup('203.0.113.7')).resolves.toMatchObject({
            timezoneId: 'Asia/Tokyo',
        });
        await expect(resolver.lookup('2001:db8:1234:5::1')).resolves.toBeNull();
    });
    it('rejects when the database file is missing', async () => {
        const resolver = new GeoIp_1.MmdbGeoIpResolver(Path.join(tmpDir, 'missing.mmdb'));
        await expect(resolver.lookup('203.0.113.7')).rejects.toThrow(/ENOENT/);
    });
    it('reads the database again after it changes on disk', async () => {
        GeoIp_1.MmdbGeoIpResolver.refreshCheckIntervalMs = 0;
        const refreshedPath = Path.join(tmpDir, 'refreshed.mmdb');
        Fs.writeFileSync(refreshedPath, (0, buildMmdb_1.default)([{ cidr: '203.0.113.0/24', record: tokyo }]));
        const resolver = new GeoIp_1.MmdbGeoIpResolver(refreshedPath);
        await expect(resolver.lookup('203.0.113.7')).resolves.toMatchObject({
            timezoneId: 'Asia/Tokyo',
        });
        Fs.writeFileSync(refreshedPath, (0, buildMmdb_1.default)([{ cidr: '203.0.113.0/24', record: oregon }]));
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
        const resolver = new GeoIp_1.MmdbGeoIpResolver(databasePath, { asnDatabasePath });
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
        const resolver = new GeoIp_1.MmdbGeoIpResolver(null, { asnDatabasePath });
        await expect(resolver.lookup('198.51.100.9')).resolves.toMatchObject({
            timezoneId: undefined,
            asn: 7922,
            isHostingNetwork: false,
        });
    });
});
describe('isHostingNetwork', () => {
    it('knows the large clouds by number and hosting companies by name', () => {
        expect((0, HostingNetworks_1.isHostingNetwork)(16509, 'AMAZON-02')).toBe(true);
        expect((0, HostingNetworks_1.isHostingNetwork)(14061, 'DIGITALOCEAN-ASN')).toBe(true);
        expect((0, HostingNetworks_1.isHostingNetwork)(64512, 'Some Cloud Services GmbH')).toBe(true);
        expect((0, HostingNetworks_1.isHostingNetwork)(64512, 'Example Data Center LLC')).toBe(true);
        expect((0, HostingNetworks_1.isHostingNetwork)(7922, 'COMCAST-7922')).toBe(false);
        expect((0, HostingNetworks_1.isHostingNetwork)(3320, 'Deutsche Telekom AG')).toBe(false);
        expect((0, HostingNetworks_1.isHostingNetwork)(21928, 'T-MOBILE-AS21928')).toBe(false);
        expect((0, HostingNetworks_1.isHostingNetwork)(undefined, undefined)).toBe(false);
    });
});
describe('getDefaultGeoIpResolver', () => {
    it('reads networks from ULX_GEOIP_ASN_DB', async () => {
        process.env.ULX_GEOIP_ASN_DB = asnDatabasePath;
        const resolver = (0, GeoIp_1.getDefaultGeoIpResolver)();
        await expect(resolver.lookup('203.0.113.7')).resolves.toMatchObject({ asn: 16509 });
    });
    it('is off unless ULX_GEOIP_DB is set', () => {
        expect((0, GeoIp_1.getDefaultGeoIpResolver)()).toBeNull();
        process.env.ULX_GEOIP_DB = databasePath;
        const resolver = (0, GeoIp_1.getDefaultGeoIpResolver)();
        expect(resolver).toBeInstanceOf(GeoIp_1.MmdbGeoIpResolver);
        expect(resolver.databasePath).toBe(databasePath);
    });
});
describe('isValidTimezoneId', () => {
    it('accepts IANA timezone names only', () => {
        expect((0, GeoIp_1.isValidTimezoneId)('America/Los_Angeles')).toBe(true);
        expect((0, GeoIp_1.isValidTimezoneId)('UTC')).toBe(true);
        expect((0, GeoIp_1.isValidTimezoneId)('Mars/Olympus_Mons')).toBe(false);
        expect((0, GeoIp_1.isValidTimezoneId)('')).toBe(false);
        expect((0, GeoIp_1.isValidTimezoneId)(undefined)).toBe(false);
    });
});
//# sourceMappingURL=geoIp.test.js.map