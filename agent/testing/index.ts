import * as Helpers from './helpers';
import * as BrowserUtils from './browserUtils';
import TestLogger from './TestLogger';
import env from './env';

export { Helpers, BrowserUtils, TestLogger, env };

export const testIfNotOnGithubMac: typeof test = (
  process.env.CI === 'true' && process.platform === 'darwin' ? test.skip : test
) as typeof test;

export const testIfNotOnGithubWindows: typeof test = (
  process.env.CI === 'true' && process.platform === 'win32' ? test.skip : test
) as typeof test;

/**
 * A test that needs the public internet: an interop check against a real service, such as a public DNS
 * resolver or Google's servers (#119). It runs only when HERO_NETWORK_TESTS=1, which the weekly Test Matrix
 * run sets. Every other test uses local servers, so a test run doesn't depend on outside services.
 */
export const isNetworkTestRun = process.env.HERO_NETWORK_TESTS === '1';
export const networkTest: typeof test = (isNetworkTestRun ? test : test.skip) as typeof test;
