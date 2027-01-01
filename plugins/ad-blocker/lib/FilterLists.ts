import * as Fs from 'fs';
import * as Path from 'path';
import { createHash, randomUUID } from 'crypto';
import type { FiltersEngine } from '@ghostery/adblocker';

/** Lists a short name stands for. Any other entry must be an http(s) URL of a list in EasyList syntax. */
export const knownLists: Record<string, string> = {
  easylist: 'https://easylist.to/easylist/easylist.txt',
  easyprivacy: 'https://easylist.to/easylist/easyprivacy.txt',
};

export const defaultLists = ['easylist', 'easyprivacy'];

export const updateCommand =
  'pnpm add @stag-org/ad-blocker-plugin && pnpm exec hero-ad-blocker update';

interface IListsManifest {
  [listId: string]: { url: string; downloadedAt: string; bytes: number };
}

export class MissingFilterListsError extends Error {
  constructor(dataDir: string, missing: string[]) {
    super(
      `Ad blocking (blockAds) needs filter lists that have not been downloaded: ${missing.join(
        ', ',
      )}. Download them where Core runs with: ${updateCommand} --data-dir "${dataDir}" ${missing
        .map(x => (x in knownLists ? x : `"${x}"`))
        .join(' ')}`,
    );
    this.name = 'MissingFilterListsError';
  }
}

export function getAdBlockerDir(dataDir: string): string {
  return Path.join(dataDir, 'ad-blocker');
}

/** A file-safe id for a list: its short name, or a name derived from its URL. */
export function getListId(list: string): string {
  if (list in knownLists) return list;
  if (!/^https?:\/\//.test(list)) {
    throw new Error(
      `"${list}" is not a filter list this plugin knows (${Object.keys(knownLists).join(
        ', ',
      )}) or an http(s) URL.`,
    );
  }
  const url = new URL(list);
  const name = `${url.hostname}${url.pathname}`.replace(/[^a-z0-9.-]+/gi, '_').slice(0, 60);
  const hash = createHash('sha1').update(list).digest('hex').slice(0, 8);
  return `${name}-${hash}`;
}

function getListUrl(list: string): string {
  return knownLists[list] ?? list;
}

function getEngineFile(dataDir: string, lists: string[]): string {
  const ids = [...new Set(lists.map(getListId))].sort();
  const key = createHash('sha1').update(ids.join('\n')).digest('hex').slice(0, 12);
  return Path.join(getAdBlockerDir(dataDir), `engine-${key}.bin`);
}

function getListFile(dataDir: string, list: string): string {
  return Path.join(getAdBlockerDir(dataDir), 'lists', `${getListId(list)}.txt`);
}

function metadataFile(dataDir: string, list: string): string {
  return Path.join(getAdBlockerDir(dataDir), 'metadata', `${getListId(list)}.json`);
}

function writeAtomic(file: string, data: string | Uint8Array): void {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    Fs.writeFileSync(temporary, data, { flag: 'wx' });
    Fs.renameSync(temporary, file);
  } finally {
    Fs.rmSync(temporary, { force: true });
  }
}

// Each list owns its freshness record. Concurrent refreshes of unrelated lists
// never need a shared read/modify/write cycle. Keep reading legacy installations.
function readManifest(dataDir: string, lists: string[]): IListsManifest {
  let manifest: IListsManifest = {};
  try {
    manifest =
      JSON.parse(Fs.readFileSync(Path.join(getAdBlockerDir(dataDir), 'lists.json'), 'utf8')) ?? {};
  } catch {}
  for (const list of lists) {
    try {
      manifest[getListId(list)] = JSON.parse(Fs.readFileSync(metadataFile(dataDir, list), 'utf8'));
    } catch {}
  }
  return manifest;
}

function adblocker(): typeof import('@ghostery/adblocker') {
  // loaded on first use, so a Core that never blocks ads never loads the engine
  return require('@ghostery/adblocker');
}

function sourceVersion(dataDir: string, lists: string[]): string {
  return JSON.stringify(
    lists
      .map(list => {
        const stat = Fs.statSync(getListFile(dataDir, list), { bigint: true });
        return [getListId(list), String(stat.mtimeNs), String(stat.ino), String(stat.size)];
      })
      .sort(),
  );
}

function compile(dataDir: string, lists: string[]): FiltersEngine {
  const inputs = sourceVersion(dataDir, lists);
  const text = lists.map(list => Fs.readFileSync(getListFile(dataDir, list), 'utf8')).join('\n');
  const engine = adblocker().FiltersEngine.parse(text, {
    loadCosmeticFilters: false,
    loadNetworkFilters: true,
    enableCompression: false,
    enableHtmlFiltering: false,
    // keeps each filter's line as written in its list, so a blocked resource can say which rule blocked it
    debug: true,
  });
  const engineFile = getEngineFile(dataDir, lists);
  writeAtomic(engineFile, engine.serialize());
  writeAtomic(`${engineFile}.sources`, inputs);
  enginesByFile.delete(engineFile);
  return engine;
}

const enginesByFile = new Map<string, { mtimeMs: number; engine: FiltersEngine }>();

/**
 * The compiled engine for these lists, shared by every session of this process (matching is read-only). It is read
 * from the engine file the update command wrote, or compiled from the downloaded lists. Never downloads anything.
 */
export function loadEngine(dataDir: string, lists: string[] = defaultLists): FiltersEngine {
  const missing = lists.filter(list => !Fs.existsSync(getListFile(dataDir, list)));
  if (missing.length) throw new MissingFilterListsError(dataDir, missing);

  const engineFile = getEngineFile(dataDir, lists);
  let mtimeMs: number;
  try {
    if (Fs.readFileSync(`${engineFile}.sources`, 'utf8') !== sourceVersion(dataDir, lists))
      return compile(dataDir, lists);
    mtimeMs = Fs.statSync(engineFile).mtimeMs;
  } catch {
    const engine = compile(dataDir, lists);
    enginesByFile.set(engineFile, { mtimeMs: Fs.statSync(engineFile).mtimeMs, engine });
    return engine;
  }
  const cached = enginesByFile.get(engineFile);
  if (cached?.mtimeMs === mtimeMs) return cached.engine;

  let engine: FiltersEngine;
  try {
    engine = adblocker().FiltersEngine.deserialize(Fs.readFileSync(engineFile));
  } catch {
    engine = compile(dataDir, lists);
    mtimeMs = Fs.statSync(engineFile).mtimeMs;
  }
  enginesByFile.set(engineFile, { mtimeMs, engine });
  return engine;
}

/** Downloads the lists into dataDir and writes the compiled engine beside them. */
export async function updateLists(
  dataDir: string,
  lists: string[] = defaultLists,
): Promise<{ engineFile: string; networkFilters: number; lists: IListsManifest }> {
  lists.forEach(getListId); // throws for an entry that is neither a known list nor a URL
  Fs.mkdirSync(Path.join(getAdBlockerDir(dataDir), 'lists'), { recursive: true });
  Fs.mkdirSync(Path.join(getAdBlockerDir(dataDir), 'metadata'), { recursive: true });
  const manifest: IListsManifest = {};
  const errors: Error[] = [];
  for (const list of lists) {
    try {
      const url = getListUrl(list);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Could not download ${url}: ${response.status} ${response.statusText}`);
      }
      const text = await response.text();
      const listFile = getListFile(dataDir, list);
      const entry = { url, downloadedAt: new Date().toISOString(), bytes: Buffer.byteLength(text) };
      writeAtomic(listFile, text);
      writeAtomic(metadataFile(dataDir, list), JSON.stringify(entry));
      manifest[getListId(list)] = entry;
    } catch (error) {
      errors.push(error as Error);
    }
  }
  // Keep the previous file for a failed download. A later load also notices
  // changed inputs if a partial refresh could not build a complete set.
  if (errors.length) throw errors[0];
  const engine = compile(dataDir, lists);
  // a later loadEngine reads the new file (its mtime changed)
  const networkFilters = engine.getFilters().networkFilters.length;
  return {
    engineFile: getEngineFile(dataDir, lists),
    networkFilters,
    lists: Object.fromEntries(lists.map(x => [getListId(x), manifest[getListId(x)]])),
  };
}

const refreshing = new Map<string, Promise<any>>();

/**
 * Downloads the lists again in the background when the oldest was downloaded more than refreshHours ago. The
 * session that triggers it keeps the engine it has; later sessions get the new one.
 */
export function refreshIfStale(
  dataDir: string,
  lists: string[],
  refreshHours: number,
  onError: (error: Error) => void,
): void {
  if (!(refreshHours > 0)) return;
  const manifest = readManifest(dataDir, lists);
  const stale = lists.filter(list => {
    const last = Date.parse(manifest[getListId(list)]?.downloadedAt ?? '') || 0;
    return (
      !Fs.existsSync(getListFile(dataDir, list)) || Date.now() - last >= refreshHours * 60 * 60e3
    );
  });
  if (!stale.length) return;
  const key = getEngineFile(dataDir, stale);
  if (refreshing.has(key)) return;
  const promise = updateLists(dataDir, stale)
    .catch(onError)
    .finally(() => refreshing.delete(key));
  refreshing.set(key, promise);
}
