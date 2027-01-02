"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.networkTest = exports.isNetworkTestRun = exports.testIfNotOnGithubWindows = exports.testIfNotOnGithubMac = exports.env = exports.TestLogger = exports.BrowserUtils = exports.Helpers = void 0;
const Helpers = __importStar(require("./helpers"));
exports.Helpers = Helpers;
const BrowserUtils = __importStar(require("./browserUtils"));
exports.BrowserUtils = BrowserUtils;
const TestLogger_1 = __importDefault(require("./TestLogger"));
exports.TestLogger = TestLogger_1.default;
const env_1 = __importDefault(require("./env"));
exports.env = env_1.default;
exports.testIfNotOnGithubMac = (process.env.CI === 'true' && process.platform === 'darwin' ? test.skip : test);
exports.testIfNotOnGithubWindows = (process.env.CI === 'true' && process.platform === 'win32' ? test.skip : test);
/**
 * A test that needs the public internet: an interop check against a real service, such as a public DNS
 * resolver or Google's servers (#119). It runs only when HERO_NETWORK_TESTS=1, which the weekly Test Matrix
 * run sets. Every other test uses local servers, so a test run doesn't depend on outside services.
 */
exports.isNetworkTestRun = process.env.HERO_NETWORK_TESTS === '1';
exports.networkTest = (exports.isNetworkTestRun ? test : test.skip);
//# sourceMappingURL=index.js.map