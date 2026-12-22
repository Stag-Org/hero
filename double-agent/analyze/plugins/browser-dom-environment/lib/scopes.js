"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.scopesBySuffix = void 0;
exports.scopeOfPath = scopeOfPath;
exports.createScopeChecks = createScopeChecks;
exports.readValue = readValue;
const BooleanCheck_1 = require("@double-agent/analyze/lib/checks/BooleanCheck");
const CheckGenerator_1 = require("./CheckGenerator");
/**
 * The workers and iframes DoubleAgent dumps besides the main window (collect plugin browser-dom-environment), by the
 * profile file suffix they are saved under. Their checks are named `<scope>:<path>`.
 */
exports.scopesBySuffix = {
    'https-dedicated-worker': 'dedicatedWorker',
    'https-shared-worker': 'sharedWorker',
    'https-service-worker': 'serviceWorker',
    'https-iframe': 'iframe',
    'https-iframe-sandbox': 'iframeSandbox',
    'https-iframe-cross-domain': 'iframeCrossDomain',
};
// navigator values a page can read in the main window and in each scope: real Chrome reports the same in all of them
const sharedNavigatorProps = [
    'userAgent',
    'appVersion',
    'platform',
    'hardwareConcurrency',
    'deviceMemory',
    'language',
    'languages',
];
function scopeOfPath(path) {
    const scope = path.split(':')[0];
    return Object.values(exports.scopesBySuffix).includes(scope) ? scope : undefined;
}
/**
 * Checks for every scope the profile has: the scope's own objects (compared with the reference's same scope), and
 * whether its navigator values agree with the main window's.
 */
function createScopeChecks(profile) {
    const checks = [];
    const mainWindow = profile.data.https?.window;
    for (const [suffix, scope] of Object.entries(exports.scopesBySuffix)) {
        const dump = profile.data[suffix];
        if (!dump)
            continue;
        // a worker or frame dump is rooted at `self`; name it `window` so the path patterns in config apply to it too
        const asWindow = JSON.parse(JSON.stringify({ window: dump.self ?? dump.window, detached: dump.detached }).replace(/"self\./g, '"window.'));
        for (const check of new CheckGenerator_1.default(profile, asWindow).checks) {
            check.meta = { ...check.meta, path: `${scope}:${check.meta.path}` };
            checks.push(check);
        }
        if (mainWindow)
            checks.push(...createAgreementChecks(profile, scope, mainWindow, asWindow.window));
    }
    return checks;
}
function createAgreementChecks(profile, scope, mainWindow, scopeWindow) {
    const { userAgentId } = profile;
    const checks = [];
    for (const prop of sharedNavigatorProps) {
        const mainValue = readValue(mainWindow.navigator?.[prop]);
        const scopeValue = readValue(scopeWindow?.navigator?.[prop]);
        if (mainValue === undefined || scopeValue === undefined)
            continue;
        checks.push(new BooleanCheck_1.default({ userAgentId }, { path: `${scope}:matchesWindow:navigator.${prop}` }, mainValue === scopeValue));
    }
    return checks;
}
// a dumped value (`{ _$type, _$value }`), or an array of them, as a comparable string
function readValue(descriptor) {
    if (!descriptor || typeof descriptor !== 'object')
        return undefined;
    if ('_$value' in descriptor)
        return JSON.stringify(descriptor._$value);
    const items = Object.keys(descriptor)
        .filter(key => /^\d+$/.test(key))
        .sort((a, b) => Number(a) - Number(b))
        .map(key => descriptor[key]?._$value);
    if (!items.length)
        return undefined;
    return JSON.stringify(items);
}
//# sourceMappingURL=scopes.js.map