import * as Fs from 'fs';
import { gunzipSync } from 'zlib';

const workerKinds = ['dedicated-worker', 'shared-worker', 'service-worker'];

/**
 * The workers of each runtime Hero runs on, from the local DOM profiles (`browser-dom-environment--https-<kind>--1`):
 * Linux, and each macOS and Windows version whose local profile has its workers (#305). Pages on those get their
 * polyfill from the BrowserStack references; workers only have local profiles.
 */
export default function getFoundationWorkerDoms(
  forBrowserId: string,
  profilesDir: string,
): {
  [operatingSystemId: string]: { [workerKind: string]: any };
} {
  const result: { [operatingSystemId: string]: { [workerKind: string]: any } } = {};
  for (const { osId, workerKind, path } of listFoundationWorkers(forBrowserId, profilesDir)) {
    const { data } = JSON.parse(gunzipSync(Fs.readFileSync(path)).toString());
    result[osId] ??= {};
    result[osId][workerKind] = data;
  }
  return result;
}

/** The worker dumps getFoundationWorkerDoms reads. */
export function listFoundationWorkers(
  forBrowserId: string,
  profilesDir: string,
): { osId: string; workerKind: string; path: string }[] {
  const result: { osId: string; workerKind: string; path: string }[] = [];
  if (!Fs.existsSync(profilesDir)) return result;
  for (const dirName of Fs.readdirSync(profilesDir)) {
    const [osId, browserId, features] = dirName.split('--');
    const isRuntimeOs = osId === 'linux' || /^(mac-os|windows)-/.test(osId);
    if (browserId !== forBrowserId || !isRuntimeOs || features !== 'headless-devtools') continue;
    for (const workerKind of workerKinds) {
      const path = `${profilesDir}/${dirName}/browser-dom-environment--https-${workerKind}--1.json.gz`;
      if (Fs.existsSync(path)) result.push({ osId, workerKind, path });
    }
  }
  return result;
}
