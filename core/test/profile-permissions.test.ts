import UserProfile from '../lib/UserProfile';

test.each([true, false])(
  'profile export excludes inferred location only (inferred=%s)',
  async inferred => {
    const geolocation = { latitude: 10, longitude: 11 };
    const session = {
      requireBrowserContext: () => ({ getCookies: async () => [] }),
      tabsById: new Map(),
      options: {},
      emulationProfile: { geolocation, isGeolocationInferred: inferred },
    };
    const exported = await UserProfile.export(session as any);
    expect(JSON.parse(JSON.stringify(exported)).geolocation).toEqual(
      inferred ? undefined : geolocation,
    );
  },
);
