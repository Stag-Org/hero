"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = getFoundationWorkerDoms;
const Fs = require("fs");
const zlib_1 = require("zlib");
const workerKinds = ['dedicated-worker', 'shared-worker', 'service-worker'];
/**
 * The workers of each runtime Hero runs on, from the local DOM profiles (`browser-dom-environment--https-<kind>--1`):
 * Linux, and each macOS version whose local profile has its workers (#305). Pages on macOS get their polyfill from
 * the BrowserStack references; workers only have local profiles.
 */
function getFoundationWorkerDoms(forBrowserId, profilesDir) {
    const result = {};
    if (!Fs.existsSync(profilesDir))
        return result;
    for (const dirName of Fs.readdirSync(profilesDir)) {
        const [osId, browserId, features] = dirName.split('--');
        const isRuntimeOs = osId === 'linux' || osId.startsWith('mac-os-');
        if (browserId !== forBrowserId || !isRuntimeOs || features !== 'headless-devtools')
            continue;
        for (const workerKind of workerKinds) {
            const path = `${profilesDir}/${dirName}/browser-dom-environment--https-${workerKind}--1.json.gz`;
            if (!Fs.existsSync(path))
                continue;
            const { data } = JSON.parse((0, zlib_1.gunzipSync)(Fs.readFileSync(path)).toString());
            result[osId] ??= {};
            result[osId][workerKind] = data;
        }
    }
    return result;
}
//# sourceMappingURL=getFoundationWorkerDoms.js.map