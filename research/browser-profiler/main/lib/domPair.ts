import { promises as Fs } from 'fs';
import * as Path from 'path';
import { gzipSync, gunzipSync } from 'zlib';
export async function publishPair(
  first: string,
  second: string,
  target: string,
  plugin: string,
  count: number,
): Promise<void> {
  const work = await Fs.mkdtemp(Path.join(Path.dirname(target), '.pair-'));
  const stage = Path.join(work, 'output');
  const backup = Path.join(work, 'prior');
  let keep = false;
  try {
    await Fs.mkdir(stage);
    const names = new Set<string>();
    for (const [idx, source] of [first, second].entries()) {
      const seen = new Set<string>();
      for (const name of await Fs.readdir(source)) {
        if (!name.startsWith(plugin) || !/[.]json([.]gz)?$/.test(name)) continue;
        const stem = name.replace(/[.]json([.]gz)?$/, '');
        if (seen.has(stem) || (idx === 1 && !names.has(stem)))
          throw new Error('Ambiguous DOM capture: ' + stem);
        seen.add(stem);
        names.add(stem);
        const raw = await Fs.readFile(Path.join(source, name));
        const json = name.endsWith('.gz') ? gunzipSync(raw) : raw;
        JSON.parse(json.toString());
        await Fs.writeFile(
          Path.join(stage, stem + '--' + (idx + 1) + '.json.gz'),
          name.endsWith('.gz') ? raw : gzipSync(raw),
        );
      }
      if (!seen.size || seen.size !== count) throw new Error('Incomplete DOM capture');
    }
    let exists = true;
    try {
      await Fs.rename(target, backup);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      exists = false;
    }
    try {
      await Fs.rename(stage, target);
    } catch (error) {
      if (exists) {
        keep = true;
        await Fs.rename(backup, target);
        keep = false;
      }
      throw error;
    }
  } finally {
    if (!keep) await Fs.rm(work, { recursive: true, force: true });
  }
}

/**
 * Whether `target` holds a pair publishPair made from the captures now in `first`. A dump that is missing, or a link to
 * one that is gone, makes it incomplete; captures collected again since make it old.
 */
export async function isPairCurrent(
  first: string,
  target: string,
  plugin: string,
  count: number,
): Promise<boolean> {
  try {
    const names = (await Fs.readdir(first)).filter(
      name => name.startsWith(plugin) && /[.]json([.]gz)?$/.test(name),
    );
    if (names.length !== count) return false;
    for (const name of names) {
      const pairPath = Path.join(target, name.replace(/[.]json([.]gz)?$/, ''));
      gunzipSync(await Fs.readFile(pairPath + '--2.json.gz')); // throws on one cut short
      const source = await Fs.readFile(Path.join(first, name));
      const copy = await Fs.readFile(pairPath + '--1.json.gz');
      if (source.equals(copy)) continue;
      const json = name.endsWith('.gz') ? gunzipSync(source) : source;
      if (!json.equals(gunzipSync(copy))) return false;
    }
    return true;
  } catch {
    return false;
  }
}
