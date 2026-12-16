// Chrome packages are @stag-org/chrome-N-0, published from Stag-Org/chrome-versions
export const chromePackageScope = '@stag-org';

export function toBrowserId(packageNameOrId: string): string {
  return packageNameOrId?.replace(/^@stag-org\//, '');
}

/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0". Returns null when it isn't
 * installed.
 */
export function requireChromePackage(browserId: string): any {
  try {
    // eslint-disable-next-line global-require,import/no-dynamic-require
    const ChromeVersion = require(`${chromePackageScope}/${toBrowserId(browserId)}`);
    return ChromeVersion.default ?? ChromeVersion;
  } catch {
    return null;
  }
}
