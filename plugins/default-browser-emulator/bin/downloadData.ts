#!/usr/bin/env node
import { httpGet } from '@stag-org/commons/lib/downloadFile';
import * as Tar from 'tar';
import { createWriteStream } from 'fs';
import * as Fs from 'fs/promises';
import * as Path from 'path';
import type { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { emulatorDataDir } from '../paths';

/**
 * Download the latest data files for the browser engines into ./data
 */
const url = 'https://github.com/Stag-Org/unblocked-emulator-data/archive/refs/heads/main.tar.gz';

export async function installArchive(input: Readable, destination: string): Promise<void> {
  await Fs.mkdir(Path.dirname(destination), { recursive: true });
  const tmp = await Fs.mkdtemp(Path.join(Path.dirname(destination), '.hero-data-'));
  let preserveBackup = false;
  try {
    const archive = Path.join(tmp, 'dataset.tar.gz');
    const stage = Path.join(tmp, 'extracted');
    await Fs.mkdir(stage);
    await pipeline(input, createWriteStream(archive, { flags: 'wx' }));
    await Tar.extract({
      file: archive,
      cwd: stage,
      strip: 1,
      strict: true,
      filter: (_path, entry) =>
        'type' in entry && (entry.type === 'File' || entry.type === 'Directory'),
    });
    const manifest = 'browserEngineOptions.json';
    const options = JSON.parse(await Fs.readFile(Path.join(stage, manifest), 'utf8'));
    const profiles = (await Fs.readdir(stage, { withFileTypes: true })).filter(
      entry => entry.isDirectory() && entry.name.startsWith('as-'),
    );
    // The catalog can include releases with no collected profile yet.
    if (
      !Array.isArray(options) ||
      !options.some(option => profiles.some(p => p.name === 'as-' + option?.id))
    ) {
      throw new Error('The dataset has no profile matching its browser engine manifest');
    }
    await Fs.mkdir(destination, { recursive: true });
    // The destination can be a Git submodule. Replace only the managed entries.
    const lock = Path.join(destination, '.install-lock');
    await Fs.mkdir(lock);
    const undo: (() => Promise<void>)[] = [];
    try {
      for (const name of [...profiles.map(p => p.name), manifest]) {
        const current = Path.join(destination, name);
        const backup = Path.join(tmp, 'saved-' + name);
        const incoming = Path.join(stage, name);
        try {
          await Fs.rename(current, backup);
          undo.push(() => Fs.rename(backup, current));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
        await Fs.rename(incoming, current);
        undo.push(() => Fs.rename(current, incoming));
      }
    } catch (error) {
      for (const restore of undo.reverse()) {
        try {
          await restore();
        } catch {
          preserveBackup = true;
        }
      }
      if (preserveBackup) throw new Error('Dataset rollback incomplete. Retained files at ' + tmp);
      throw error;
    } finally {
      await Fs.rmdir(lock);
    }
  } finally {
    if (!preserveBackup) await Fs.rm(tmp, { recursive: true, force: true });
  }
}

async function downloadData(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = httpGet(url, response => {
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error('Dataset download failed with HTTP ' + response.statusCode));
        return;
      }
      installArchive(response, emulatorDataDir).then(resolve, reject);
    });
    request.once('error', reject);
  });
}

if (require.main === module) {
  downloadData()
    .then(() => console.info('Browser data downloaded successfully'))
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
}
