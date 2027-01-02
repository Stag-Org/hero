import * as Fs from 'fs';
import * as Path from 'path';
import IDomProfile, {
  IProfileDataByProtocol,
} from '@double-agent/collect-browser-dom-environment/interfaces/IProfile';
import IDomPolyfill from '@stag-org/unblocked-specification/plugin/IDomPolyfill';
import BrowserProfiler from '@stag-org/unblocked-browser-profiler';
import DomBridger from '@stag-org/unblocked-browser-profiler-dom-bridger';
import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import { gunzipSync } from 'zlib';
import generatePolyfill from '../generatePolyfill';
import getFoundationWorkerDoms, { listFoundationWorkers } from '../getFoundationWorkerDoms';
import Config from './Config';
import EmulatorData from '../EmulatorData';

const browserstackProfilesDir = Path.join(BrowserProfiler.dataDir, 'profiled-doms/browserstack');
const localProfilesDir = Path.join(BrowserProfiler.dataDir, 'profiled-doms/local');

function log(message: string, ...args: any[]): void {
  // biome-ignore lint/suspicious/noConsole: prints to the console on purpose
  console.log(message, ...args);
}

export default class DomPolyfillJson {
  // biome-ignore lint/suspicious/noShadow: index signature keys, which only label the type
  private readonly dataMap: { [osId: string]: { [osId: string]: IDomPolyfill } } = {};
  // emulated os -> runtime os -> worker kind -> polyfill (#271)
  private readonly workerDataMap: {
    // biome-ignore lint/suspicious/noShadow: index signature keys, which only label the type
    [osId: string]: { [osId: string]: { [workerKind: string]: IDomPolyfill } };
  } = {};

  constructor(config: Config, userAgentIds: string[]) {
    if (!config.browserEngineOption) return;
    const foundationDomsByOsId = getFoundationDoms(config.browserId);
    const foundationWorkerDomsByOsId = getFoundationWorkerDoms(config.browserId, localProfilesDir);

    for (const userAgentId of userAgentIds) {
      const profile = BrowserProfiler.getProfile<IBaseProfile<IProfileDataByProtocol>>(
        'browser-dom-environment',
        userAgentId,
      );
      const { operatingSystemId: emulateOsId } =
        BrowserProfiler.extractMetaFromUserAgentId(userAgentId);
      for (const runtimeOsId of Object.keys(foundationDomsByOsId)) {
        const foundationDom = foundationDomsByOsId[runtimeOsId];

        const polyfill = generatePolyfill(profile.data.https, foundationDom);
        // apply devtools, browserstack, headless indicator removes
        DomBridger.removeDevtoolsFromPolyfill(polyfill);
        DomBridger.removeBrowserstackFromPolyfill(polyfill);
        DomBridger.removeHeadlessFromPolyfill(polyfill);
        // remove variations
        DomBridger.removeVariationsFromPolyfill(polyfill);
        // remove stuff not support by our polyfill plugin
        DomBridger.removeCustomCallbackFromPolyfill(polyfill, filterNotSupportedByPolyfillPlugin);

        this.dataMap[emulateOsId] = this.dataMap[emulateOsId] || {};
        this.dataMap[emulateOsId][runtimeOsId] = polyfill;
      }

      for (const [runtimeOsId, workerDoms] of Object.entries(foundationWorkerDomsByOsId)) {
        for (const [workerKind, runtimeWorkerDom] of Object.entries(workerDoms)) {
          const emulatedWorkerDom = (profile.data as any)[`https-${workerKind}`];
          if (!emulatedWorkerDom) continue;
          const polyfill = generatePolyfill(
            asWindowScope(emulatedWorkerDom),
            asWindowScope(runtimeWorkerDom),
          );
          DomBridger.removeDevtoolsFromPolyfill(polyfill);
          DomBridger.removeBrowserstackFromPolyfill(polyfill);
          DomBridger.removeHeadlessFromPolyfill(polyfill);
          DomBridger.removeVariationsFromPolyfill(polyfill);
          DomBridger.removeCustomCallbackFromPolyfill(polyfill, filterNotSupportedByPolyfillPlugin);
          // Only what the worker has or lacks, and the order. Values that differ come from the machine, the session
          // (user agent, time zone, the page's address) or the DoubleAgent page itself, not the operating system.
          const { add, remove, reorder } = polyfill;
          for (const item of add) useWindowConstruction(item, profile.data.https.window);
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

  public save(dataDir: string): void {
    for (const [emulateOsId, dataByRuntimeOsId] of Object.entries(this.dataMap)) {
      const dataOsDir = EmulatorData.getEmulatorDataOsDir(dataDir, emulateOsId);
      if (!Fs.existsSync(dataOsDir)) Fs.mkdirSync(dataOsDir, { recursive: true });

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
      const dataOsDir = EmulatorData.getEmulatorDataOsDir(dataDir, emulateOsId);
      if (!Fs.existsSync(dataOsDir)) Fs.mkdirSync(dataOsDir, { recursive: true });
      for (const [runtimeOsId, byWorkerKind] of Object.entries(dataByRuntimeOsId)) {
        const path = Path.join(dataOsDir, `dom-polyfill-workers-when-runtime-${runtimeOsId}.json`);
        for (const [workerKind, { add, remove }] of Object.entries(byWorkerKind)) {
          if (!add.length && !remove.length) continue;
          log(`\n${path} (${workerKind})`);
          for (const item of add) log(`- ADD ${item.path}.${item.propertyName}`);
          for (const item of remove) log(`- REMOVE ${item.path}.${item.propertyName}`);
        }
        Fs.writeFileSync(path, `${JSON.stringify(byWorkerKind, null, 2)}\n`);
      }
    }
  }

  public static clean(dataDir: string, userAgentIds: string[]): void {
    for (const userAgentId of userAgentIds) {
      const { operatingSystemId: emulateOsId } =
        BrowserProfiler.extractMetaFromUserAgentId(userAgentId);
      const dataOsDir = EmulatorData.getEmulatorDataOsDir(dataDir, emulateOsId);
      if (Fs.existsSync(dataOsDir)) Fs.rmSync(dataOsDir, { recursive: true });
    }
  }

  public static hasAllDomPolyfills(
    browserId: string,
    dataDir: string,
    userAgentIds: string[],
  ): boolean {
    const osIds = getFoundationDomOsIds(browserId);
    const workers = listFoundationWorkers(browserId, localProfilesDir);
    for (const userAgentId of userAgentIds) {
      const { operatingSystemId: emulateOsId } =
        BrowserProfiler.extractMetaFromUserAgentId(userAgentId);
      const dataOsDir = EmulatorData.getEmulatorDataOsDir(dataDir, emulateOsId);
      if (!Fs.existsSync(dataOsDir)) return false;
      const files = Fs.readdirSync(dataOsDir);
      for (const runtimeOsId of osIds) {
        if (!files.includes(`dom-polyfill-when-runtime-${runtimeOsId}.json`)) return false;
      }
      const profileFiles = Fs.readdirSync(BrowserProfiler.userAgentDir(userAgentId));
      for (const { osId, workerKind } of workers) {
        // a worker polyfill is only made for the workers the emulated browser's profile has too
        if (!profileFiles.some(x => x.startsWith(`browser-dom-environment--https-${workerKind}.`)))
          continue;
        if (!files.includes(`dom-polyfill-workers-when-runtime-${osId}.json`)) return false;
      }
    }
    return true;
  }
}

function filterNotSupportedByPolyfillPlugin(
  path: string,
  propertyName: string,
  value: any,
): boolean {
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
  if (
    propertyName.includes('_$otherInvocation') &&
    typeof value === 'string' &&
    /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
  ) {
    return true;
  }

  // Currently we don't support creating otherInvocations with new()
  if (propertyName.includes('_$otherInvocation') && propertyName.includes('new()')) {
    return true;
  }

  return false;
}

function getFoundationDomOsIds(forBrowserId: string): string[] {
  const osIds = new Set<string>();
  for (const dirName of Fs.readdirSync(browserstackProfilesDir)) {
    const [osId, browserId] = dirName.split('--');
    if (browserId !== forBrowserId) continue;
    osIds.add(osId);
  }
  for (const dirName of Fs.readdirSync(localProfilesDir)) {
    if (isLocalFoundation(dirName, forBrowserId)) osIds.add('linux');
  }
  return [...osIds];
}

function isLocalFoundation(dirName: string, forBrowserId: string): boolean {
  // add linux polyfills (NOTE: these should switch to headed)
  return dirName === `linux--${forBrowserId}--headless-devtools`;
}

function getFoundationDoms(forBrowserId: string): { [operatingSystemId: string]: IDomProfile } {
  const domsByOsId: { [operatingSystemId: string]: IDomProfile } = {};
  const domPathsByOsId: { [operatingSystemId: string]: string } = {};

  for (const dirName of Fs.readdirSync(browserstackProfilesDir)) {
    const [osId, browserId] = dirName.split('--');
    if (browserId !== forBrowserId) continue;

    const startingDomPath = `${browserstackProfilesDir}/${dirName}/browser-dom-environment--https--1.json.gz`;
    const { data: dom } = JSON.parse(gunzipSync(Fs.readFileSync(startingDomPath)).toString());
    domsByOsId[osId] = dom;
    domPathsByOsId[osId] = startingDomPath;
  }

  for (const dirName of Fs.readdirSync(localProfilesDir)) {
    if (!isLocalFoundation(dirName, forBrowserId)) continue;
    const osId = 'linux';

    const startingDomPath = `${localProfilesDir}/${dirName}/browser-dom-environment--https--1.json.gz`;
    const { data: dom } = JSON.parse(gunzipSync(Fs.readFileSync(startingDomPath)).toString());
    domsByOsId[osId] = dom;
    domPathsByOsId[osId] = startingDomPath;
  }
  return domsByOsId;
}

/**
 * DoubleAgent's DOM extractor reads an object it constructed in a worker with window-only interfaces (eg
 * `instanceof HTMLElement`), so a worker's dump records `new()` as `ReferenceError: HTMLElement is not defined`
 * where the constructor itself works. Building that error into the polyfill would make `new X()` throw. Use what the
 * same constructor builds in the window instead.
 */
function useWindowConstruction(
  item: { path: string; propertyName: string; property: any },
  windowDom: any,
): void {
  const constructed = item.property?.['new()'];
  if (item.path !== 'window' || typeof constructed !== 'string') return;
  if (!/^ReferenceError: \w+ is not defined$/.test(constructed)) return;
  const fromWindow = windowDom?.[item.propertyName]?.['new()'];
  if (fromWindow && typeof fromWindow === 'object') item.property['new()'] = fromWindow;
}

/**
 * A worker's dump starts at `self`. The polyfill tools and the emulator read paths from `window` (which in a worker
 * resolves to its global scope), so the same bridges and helpers apply.
 */
function asWindowScope(dom: any): any {
  return { window: dom.self ?? dom.window, detached: dom.detached };
}

function formatBytes(bytes, decimals = 2): string {
  if (bytes === 0) return '0 Bytes';

  const k = 1e3;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const finalSize = parseFloat((bytes / k ** i).toFixed(dm));
  return `${finalSize} ${sizes[i]}`;
}
