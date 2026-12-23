// Chrome packages are @stag-org/chrome-N-0, published from Stag-Org/chrome-versions
export const chromePackageScope = '@stag-org';

export function toBrowserId(packageNameOrId: string): string {
  return packageNameOrId?.replace(/^@stag-org\//, '');
}

/**
 * Resolves a Chrome package from this package, then from the app (#59). The emulator declares the default Chrome;
 * another version is a dependency of the app, which an isolated install (pnpm) does not make visible from here.
 */
export function resolveChromePackage(packageName: string): string {
  try {
    return require.resolve(packageName);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
    const appDirs = [require.main?.path, process.cwd()].filter(Boolean) as string[];
    try {
      return require.resolve(packageName, { paths: appDirs });
    } catch {
      throw error;
    }
  }
}

/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0". Returns null when it isn't
 * installed.
 */
export function requireChromePackage(browserId: string): any {
  try {
    // eslint-disable-next-line global-require,import/no-dynamic-require
    const ChromeVersion = require(resolveChromePackage(`${chromePackageScope}/${toBrowserId(browserId)}`));
    return ChromeVersion.default ?? ChromeVersion;
  } catch {
    return null;
  }
}
