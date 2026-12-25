import * as Helpers from './helpers';
import * as BrowserUtils from './browserUtils';
import TestLogger from './TestLogger';
import env from './env';
export { Helpers, BrowserUtils, TestLogger, env };
export declare const testIfNotOnGithubMac: typeof test;
export declare const testIfNotOnGithubWindows: typeof test;
/**
 * A test that needs the public internet: an interop check against a real service, such as a public DNS
 * resolver or Google's servers (#119). It runs only when HERO_NETWORK_TESTS=1, which the weekly Test Matrix
 * run sets. Every other test uses local servers, so a test run doesn't depend on outside services.
 */
export declare const isNetworkTestRun: boolean;
export declare const networkTest: typeof test;
