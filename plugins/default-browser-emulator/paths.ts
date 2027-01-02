import { readFileSync } from 'node:fs';
import * as Path from 'path';
import * as Paths from './paths.json';

export function readDataPath(directory: string): string {
  const file = Path.join(directory, 'paths.local.json');
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return Path.resolve(directory, Paths['emulator-data']);
  }
  let local: unknown;
  try {
    local = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`Invalid JSON in ${file}`);
  }
  if (!local || typeof local !== 'object' || Array.isArray(local))
    throw new Error(`Expected an object in ${file}`);
  const value = 'emulator-data' in local ? local['emulator-data'] : Paths['emulator-data'];
  if (typeof value !== 'string' || !value.trim())
    throw new Error(`Invalid emulator-data path in ${file}`);
  return Path.resolve(directory, value);
}

export const emulatorDataDir = readDataPath(__dirname);
