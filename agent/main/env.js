"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseDisplayMode = parseDisplayMode;
const envUtils_1 = require("@stag-org/commons/lib/envUtils");
(0, envUtils_1.loadEnv)(__dirname);
const env = process.env;
const pkgJson = require('./package.json');
exports.default = {
    disableMitm: (0, envUtils_1.parseEnvBool)(env.ULX_DISABLE_MITM),
    showChrome: (0, envUtils_1.parseEnvBool)(env.ULX_SHOW_CHROME),
    // headless (default), headed (a window on the current display) or virtual (Hero starts Xvfb)
    displayMode: parseDisplayMode(env.ULX_DISPLAY_MODE),
    // the screen of the virtual display: fits the largest screen Hero emulates
    virtualDisplaySize: parseSize(env.ULX_VIRTUAL_DISPLAY_SIZE, [3840, 2160]),
    noChromeSandbox: (0, envUtils_1.parseEnvBool)(env.ULX_NO_CHROME_SANDBOX),
    useRemoteDebuggingPort: (0, envUtils_1.parseEnvBool)(env.ULX_USE_REMOTE_DEBUGGING_PORT),
    disableGpu: (0, envUtils_1.parseEnvBool)(env.ULX_DISABLE_GPU),
    defaultChromeId: env.ULX_DEFAULT_BROWSER_ID ||
        Object.keys(pkgJson.dependencies)
            .find(x => x.match(/^@(stag-org|ulixee)\/chrome-\d+-0$/))
            ?.split('/')
            ?.pop(),
    useRosettaChromeOnMac: (0, envUtils_1.parseEnvBool)(env.ULX_USE_CHROME_ROSETTA),
};
function parseDisplayMode(value) {
    if (!value)
        return undefined;
    const mode = value.trim().toLowerCase();
    if (mode === 'headless' || mode === 'headed' || mode === 'virtual')
        return mode;
    throw new Error(`ULX_DISPLAY_MODE must be headless, headed or virtual (got "${value}")`);
}
function parseSize(value, defaultSize) {
    if (!value)
        return defaultSize;
    const match = value.trim().match(/^(\d+)x(\d+)$/);
    if (!match)
        throw new Error(`ULX_VIRTUAL_DISPLAY_SIZE must look like 3840x2160 (got "${value}")`);
    return [Number(match[1]), Number(match[2])];
}
//# sourceMappingURL=env.js.map