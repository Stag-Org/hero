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
