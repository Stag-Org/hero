"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const Path = require("path");
const unblocked_browser_profiler_1 = require("@stag-org/unblocked-browser-profiler");
const unblocked_browser_profiler_dom_bridger_1 = require("@stag-org/unblocked-browser-profiler-dom-bridger");
const zlib_1 = require("zlib");
const generatePolyfill_1 = require("../generatePolyfill");
const EmulatorData_1 = require("../EmulatorData");
const browserstackProfilesDir = Path.join(unblocked_browser_profiler_1.default.dataDir, 'profiled-doms/browserstack');
const localProfilesDir = Path.join(unblocked_browser_profiler_1.default.dataDir, 'profiled-doms/local');
function log(message, ...args) {
    // eslint-disable-next-line no-console
    console.log(message, ...args);
}
class DomPolyfillJson {
    constructor(config, userAgentIds) {
        this.dataMap = {};
        // emulated os -> runtime os -> worker kind -> polyfill (#271)
        this.workerDataMap = {};
        if (!config.browserEngineOption)
            return;
        const foundationDomsByOsId = getFoundationDoms(config.browserId);
        const foundationWorkerDomsByOsId = getFoundationWorkerDoms(config.browserId);
        for (const userAgentId of userAgentIds) {
            const profile = unblocked_browser_profiler_1.default.getProfile('browser-dom-environment', userAgentId);
            const { operatingSystemId: emulateOsId } = unblocked_browser_profiler_1.default.extractMetaFromUserAgentId(userAgentId);
            for (const runtimeOsId of Object.keys(foundationDomsByOsId)) {
                const foundationDom = foundationDomsByOsId[runtimeOsId];
                const polyfill = (0, generatePolyfill_1.default)(profile.data.https, foundationDom);
                // apply devtools, browserstack, headless indicator removes
                unblocked_browser_profiler_dom_bridger_1.default.removeDevtoolsFromPolyfill(polyfill);
                unblocked_browser_profiler_dom_bridger_1.default.removeBrowserstackFromPolyfill(polyfill);
                unblocked_browser_profiler_dom_bridger_1.default.removeHeadlessFromPolyfill(polyfill);
                // remove variations
                unblocked_browser_profiler_dom_bridger_1.default.removeVariationsFromPolyfill(polyfill);
                // remove stuff not support by our polyfill plugin
                unblocked_browser_profiler_dom_bridger_1.default.removeCustomCallbackFromPolyfill(polyfill, filterNotSupportedByPolyfillPlugin);
                this.dataMap[emulateOsId] = this.dataMap[emulateOsId] || {};
                this.dataMap[emulateOsId][runtimeOsId] = polyfill;
            }
            for (const [runtimeOsId, workerDoms] of Object.entries(foundationWorkerDomsByOsId)) {
                for (const [workerKind, runtimeWorkerDom] of Object.entries(workerDoms)) {
                    const emulatedWorkerDom = profile.data[`https-${workerKind}`];
                    if (!emulatedWorkerDom)
                        continue;
                    const polyfill = (0, generatePolyfill_1.default)(asWindowScope(emulatedWorkerDom), asWindowScope(runtimeWorkerDom));
                    unblocked_browser_profiler_dom_bridger_1.default.removeDevtoolsFromPolyfill(polyfill);
                    unblocked_browser_profiler_dom_bridger_1.default.removeBrowserstackFromPolyfill(polyfill);
                    unblocked_browser_profiler_dom_bridger_1.default.removeHeadlessFromPolyfill(polyfill);
                    unblocked_browser_profiler_dom_bridger_1.default.removeVariationsFromPolyfill(polyfill);
                    unblocked_browser_profiler_dom_bridger_1.default.removeCustomCallbackFromPolyfill(polyfill, filterNotSupportedByPolyfillPlugin);
                    // Only what the worker has or lacks, and the order. Values that differ come from the machine, the session
                    // (user agent, time zone, the page's address) or the DoubleAgent page itself, not the operating system.
                    const { add, remove, reorder } = polyfill;
                    for (const item of add)
                        useWindowConstruction(item, profile.data.https.window);
                    this.workerDataMap[emulateOsId] ??= {};
                    this.workerDataMap[emulateOsId][runtimeOsId] ??= {};
                    this.workerDataMap[emulateOsId][runtimeOsId][workerKind] = {
                        add,
                        remove,
                        reorder,
                        modify: [],
                    };
                }
            }
        }
    }
    save(dataDir) {
        for (const [emulateOsId, dataByRuntimeOsId] of Object.entries(this.dataMap)) {
            const dataOsDir = EmulatorData_1.default.getEmulatorDataOsDir(dataDir, emulateOsId);
            if (!Fs.existsSync(dataOsDir))
                Fs.mkdirSync(dataOsDir, { recursive: true });
            for (const runtimeOsId of Object.keys(dataByRuntimeOsId)) {
                const dataString = JSON.stringify(dataByRuntimeOsId[runtimeOsId], null, 2);
                const domDiffsPath = Path.join(dataOsDir, `dom-polyfill-when-runtime-${runtimeOsId}.json`);
                const byteSize = Buffer.byteLength(dataString, 'utf8');
                const { add, remove, modify } = dataByRuntimeOsId[runtimeOsId];
                if (add.length || remove.length || modify.length) {
                    log('----------------------------------');
                    log(formatBytes(byteSize).padEnd(10), domDiffsPath);
                    if (add.length) {
                        log('\nMUST ADD:');
                        for (const toAdd of add || []) {
                            log(`- ${toAdd.path}.${toAdd.propertyName}`);
                        }
                    }
                    if (remove.length) {
                        log('\nMUST REMOVE:');
                        for (const item of remove || []) {
                            log(`- ${item.path}.${item.propertyName}`);
                        }
                    }
                    if (modify.length) {
                        log('\nMUST MODIFY:');
                        for (const item of modify || []) {
                            log(`- ${item.path}.${item.propertyName}`);
                        }
                    }
                }
                Fs.writeFileSync(domDiffsPath, `${dataString}\n`);
            }
        }
        for (const [emulateOsId, dataByRuntimeOsId] of Object.entries(this.workerDataMap)) {
            const dataOsDir = EmulatorData_1.default.getEmulatorDataOsDir(dataDir, emulateOsId);
            if (!Fs.existsSync(dataOsDir))
                Fs.mkdirSync(dataOsDir, { recursive: true });
            for (const [runtimeOsId, byWorkerKind] of Object.entries(dataByRuntimeOsId)) {
                const path = Path.join(dataOsDir, `dom-polyfill-workers-when-runtime-${runtimeOsId}.json`);
                for (const [workerKind, { add, remove }] of Object.entries(byWorkerKind)) {
                    if (!add.length && !remove.length)
                        continue;
                    log(`\n${path} (${workerKind})`);
                    for (const item of add)
                        log(`- ADD ${item.path}.${item.propertyName}`);
                    for (const item of remove)
                        log(`- REMOVE ${item.path}.${item.propertyName}`);
                }
                Fs.writeFileSync(path, `${JSON.stringify(byWorkerKind, null, 2)}\n`);
            }
        }
    }
    static clean(dataDir, userAgentIds) {
        for (const userAgentId of userAgentIds) {
            const { operatingSystemId: emulateOsId } = unblocked_browser_profiler_1.default.extractMetaFromUserAgentId(userAgentId);
            const dataOsDir = EmulatorData_1.default.getEmulatorDataOsDir(dataDir, emulateOsId);
            if (Fs.existsSync(dataOsDir))
                Fs.rmSync(dataOsDir, { recursive: true });
        }
    }
    static hasAllDomPolyfills(browserId, dataDir, userAgentIds) {
        const osIds = getFoundationDomOsIds(browserId);
        for (const userAgentId of userAgentIds) {
            const { operatingSystemId: emulateOsId } = unblocked_browser_profiler_1.default.extractMetaFromUserAgentId(userAgentId);
            const dataOsDir = EmulatorData_1.default.getEmulatorDataOsDir(dataDir, emulateOsId);
            if (!Fs.existsSync(dataOsDir))
                return false;
            const files = Fs.readdirSync(dataOsDir).filter(x => x.startsWith('dom-polyfill'));
            for (const runtimeOsId of osIds) {
                if (!files.some(x => x.includes(runtimeOsId)))
                    return false;
            }
        }
        return true;
    }
}
exports.default = DomPolyfillJson;
function filterNotSupportedByPolyfillPlugin(path, propertyName, value) {
    // DomExtractor timedout and produced this output
    if (value === 'Promise-like') {
        return true;
    }
    // Function needs multiple arguments
    if (typeof value === 'string' && value.includes('but only 0 present')) {
        return true;
    }
    // Handled by other plugin
    const pathsToIgnore = ['window.navigator.platform'];
    if (pathsToIgnore.includes(path)) {
        return true;
    }
    const languages = ['window.navigator.languages', 'window.navigator.language'];
    if (languages.includes(path)) {
        return true;
    }
    // A random id returned by a call (eg RTCPeerConnection.startDiagnosticLogging's session id) differs on every
    // call, not between operating systems: replaying a recorded one would skip the real call
    if (propertyName.includes('_$otherInvocation') &&
        typeof value === 'string' &&
        /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)) {
        return true;
    }
    // Currently we don't support creating otherInvocations with new()
    if (propertyName.includes('_$otherInvocation') && propertyName.includes('new()')) {
        return true;
    }
    return false;
}
function getFoundationDomOsIds(forBrowserId) {
    const osIds = new Set();
    for (const dirName of Fs.readdirSync(browserstackProfilesDir)) {
        const [osId, browserId] = dirName.split('--');
        if (browserId !== forBrowserId)
            continue;
        osIds.add(osId);
    }
    return [...osIds];
}
function getFoundationDoms(forBrowserId) {
    const domsByOsId = {};
    const domPathsByOsId = {};
    for (const dirName of Fs.readdirSync(browserstackProfilesDir)) {
        const [osId, browserId] = dirName.split('--');
        if (browserId !== forBrowserId)
            continue;
        const startingDomPath = `${browserstackProfilesDir}/${dirName}/browser-dom-environment--https--1.json.gz`;
        const { data: dom } = JSON.parse((0, zlib_1.gunzipSync)(Fs.readFileSync(startingDomPath)).toString());
        domsByOsId[osId] = dom;
        domPathsByOsId[osId] = startingDomPath;
    }
    for (const dirName of Fs.readdirSync(localProfilesDir)) {
        const [osId, browserId, features] = dirName.split('--');
        if (browserId !== forBrowserId)
            continue;
        if (osId !== 'linux')
            continue;
        // add linux polyfills (NOTE: these should switch to headed)
        if (features !== 'headless-devtools')
            continue;
        const startingDomPath = `${localProfilesDir}/${dirName}/browser-dom-environment--https--1.json.gz`;
        const { data: dom } = JSON.parse((0, zlib_1.gunzipSync)(Fs.readFileSync(startingDomPath)).toString());
        domsByOsId[osId] = dom;
        domPathsByOsId[osId] = startingDomPath;
    }
    return domsByOsId;
}
const workerKinds = ['dedicated-worker', 'shared-worker', 'service-worker'];
/**
 * The workers of the Linux runtime, from the local DOM profiles (`browser-dom-environment--https-<kind>--1`). Only
 * Linux: that's where Hero runs, and the only host whose workers are profiled.
 */
function getFoundationWorkerDoms(forBrowserId) {
    const result = {};
    if (!Fs.existsSync(localProfilesDir))
        return result;
    for (const dirName of Fs.readdirSync(localProfilesDir)) {
        const [osId, browserId, features] = dirName.split('--');
        if (browserId !== forBrowserId || osId !== 'linux' || features !== 'headless-devtools')
            continue;
        for (const workerKind of workerKinds) {
            const path = `${localProfilesDir}/${dirName}/browser-dom-environment--https-${workerKind}--1.json.gz`;
            if (!Fs.existsSync(path))
                continue;
            const { data } = JSON.parse((0, zlib_1.gunzipSync)(Fs.readFileSync(path)).toString());
            result[osId] ??= {};
            result[osId][workerKind] = data;
        }
    }
    return result;
}
/**
 * DoubleAgent's DOM extractor reads an object it constructed in a worker with window-only interfaces (eg
 * `instanceof HTMLElement`), so a worker's dump records `new()` as `ReferenceError: HTMLElement is not defined`
 * where the constructor itself works. Building that error into the polyfill would make `new X()` throw. Use what the
 * same constructor builds in the window instead.
 */
function useWindowConstruction(item, windowDom) {
    const constructed = item.property?.['new()'];
    if (item.path !== 'window' || typeof constructed !== 'string')
        return;
    if (!/^ReferenceError: \w+ is not defined$/.test(constructed))
        return;
    const fromWindow = windowDom?.[item.propertyName]?.['new()'];
    if (fromWindow && typeof fromWindow === 'object')
        item.property['new()'] = fromWindow;
}
/**
 * A worker's dump starts at `self`. The polyfill tools and the emulator read paths from `window` (which in a worker
 * resolves to its global scope), so the same bridges and helpers apply.
 */
function asWindowScope(dom) {
    return { window: dom.self ?? dom.window, detached: dom.detached };
}
function formatBytes(bytes, decimals = 2) {
    if (bytes === 0)
        return '0 Bytes';
    const k = 1e3;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    // eslint-disable-next-line no-restricted-properties
    const finalSize = parseFloat((bytes / k ** i).toFixed(dm));
    return `${finalSize} ${sizes[i]}`;
}
//# sourceMappingURL=DomPolyfill.js.map