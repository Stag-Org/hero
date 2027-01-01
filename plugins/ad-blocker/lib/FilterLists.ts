import * as Fs from 'fs';
import * as Path from 'path';
import { createHash } from 'crypto';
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

function getManifestFile(dataDir: string): string {
  return Path.join(getAdBlockerDir(dataDir), 'lists.json');
}

function readManifest(dataDir: string): IListsManifest {
  try {
    return JSON.parse(Fs.readFileSync(getManifestFile(dataDir), 'utf8'));
  } catch {
    return {};
  }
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
  Fs.writeFileSync(`${engineFile}.tmp`, engine.serialize());
  Fs.renameSync(`${engineFile}.tmp`, engineFile);
  Fs.writeFileSync(`${engineFile}.sources`, inputs);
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
  const manifest = readManifest(dataDir);
  for (const list of lists) {
    const url = getListUrl(list);
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Could not download ${url}: ${response.status} ${response.statusText}`);
    }
    const text = await response.text();
    const listFile = getListFile(dataDir, list);
    Fs.writeFileSync(`${listFile}.tmp`, text);
    Fs.renameSync(`${listFile}.tmp`, listFile);
    manifest[getListId(list)] = {
      url,
      downloadedAt: new Date().toISOString(),
      bytes: Buffer.byteLength(text),
    };
  }
  Fs.writeFileSync(getManifestFile(dataDir), JSON.stringify(manifest, null, 2));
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
  const manifest = readManifest(dataDir);
  const oldest = Math.min(
    ...lists.map(x => Date.parse(manifest[getListId(x)]?.downloadedAt ?? '') || 0),
  );
  if (Date.now() - oldest < refreshHours * 60 * 60e3) return;
  const key = getEngineFile(dataDir, lists);
  if (refreshing.has(key)) return;
  const promise = updateLists(dataDir, lists)
    .catch(onError)
    .finally(() => refreshing.delete(key));
  refreshing.set(key, promise);
}
