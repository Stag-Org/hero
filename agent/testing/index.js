"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.networkTest = exports.isNetworkTestRun = exports.testIfNotOnGithubWindows = exports.testIfNotOnGithubMac = exports.env = exports.TestLogger = exports.BrowserUtils = exports.Helpers = void 0;
const Helpers = require("./helpers");
exports.Helpers = Helpers;
const BrowserUtils = require("./browserUtils");
exports.BrowserUtils = BrowserUtils;
const TestLogger_1 = require("./TestLogger");
exports.TestLogger = TestLogger_1.default;
const env_1 = require("./env");
exports.env = env_1.default;
exports.testIfNotOnGithubMac = process.env.CI === 'true' && process.platform === 'darwin' ? test.skip : test;
exports.testIfNotOnGithubWindows = process.env.CI === 'true' && process.platform === 'win32' ? test.skip : test;
/**
 * A test that needs the public internet: an interop check against a real service, such as a public DNS
 * resolver or Google's servers (#119). It runs only when HERO_NETWORK_TESTS=1, which the weekly Test Matrix
 * run sets. Every other test uses local servers, so a test run doesn't depend on outside services.
 */
exports.isNetworkTestRun = process.env.HERO_NETWORK_TESTS === '1';
exports.networkTest = exports.isNetworkTestRun ? test : test.skip;
//# sourceMappingURL=index.js.map