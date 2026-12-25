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
Object.defineProperty(exports, "__esModule", { value: true });
const env_1 = __importStar(require("@stag-org/unblocked-agent/env"));
const envUtils_1 = require("@stag-org/commons/lib/envUtils");
(0, envUtils_1.loadEnv)(__dirname);
const env = process.env;
if (env.ULX_DATA_DIR)
    env.ULX_DATA_DIR = (0, envUtils_1.parseEnvPath)(env.ULX_DATA_DIR);
exports.default = {
    disableMitm: (0, envUtils_1.parseEnvBool)(env.ULX_DISABLE_MITM) ?? env_1.default.disableMitm,
    showChrome: (0, envUtils_1.parseEnvBool)(env.ULX_SHOW_CHROME) ?? env_1.default.showChrome,
    displayMode: (0, env_1.parseDisplayMode)(env.ULX_DISPLAY_MODE) ?? env_1.default.displayMode,
    noChromeSandbox: (0, envUtils_1.parseEnvBool)(env.ULX_NO_CHROME_SANDBOX) ?? env_1.default.noChromeSandbox,
    disableGpu: (0, envUtils_1.parseEnvBool)(env.ULX_DISABLE_GPU) ?? env_1.default.disableGpu,
    enableSqliteWal: (0, envUtils_1.parseEnvBool)(env.ULX_ENABLE_SQLITE_WAL) ?? false,
    disableSessionPersistence: (0, envUtils_1.parseEnvBool)(env.ULX_DISABLE_SESSION_PERSISTENCE),
    dataDir: env.ULX_DATA_DIR,
    // the operator switches of HeroCore (HeroCore.allowClientLaunchOptions and so on). A value set in code wins.
    allowDynamicPluginLoading: (0, envUtils_1.parseEnvBool)(env.ULX_ALLOW_DYNAMIC_PLUGIN_LOADING),
    allowSessionDbDirectoryOutsideDataDir: (0, envUtils_1.parseEnvBool)(env.ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR),
    allowExtensionsOutsideDataDir: (0, envUtils_1.parseEnvBool)(env.ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR),
    allowSessionAccessFromAnyConnection: (0, envUtils_1.parseEnvBool)(env.ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION),
    allowClientLaunchOptions: (0, envUtils_1.parseEnvBool)(env.ULX_ALLOW_CLIENT_LAUNCH_OPTIONS),
    allowAnyNavigationScheme: (0, envUtils_1.parseEnvBool)(env.ULX_ALLOW_ANY_NAVIGATION_SCHEME),
};
//# sourceMappingURL=env.js.map