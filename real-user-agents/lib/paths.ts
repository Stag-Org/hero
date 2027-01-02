import { readFileSync } from 'fs';
import * as Path from 'path';

const Paths = require('../paths.json');

let PathsLocal;
try {
  PathsLocal = require('../paths.local.json');
} catch {
  PathsLocal = {};
}

const PathsMerged = {
  ...Paths,
  ...PathsLocal,
};

export const dataDir = Path.resolve(__dirname, '..', PathsMerged.data);

export function getDataFilePath(path: string): string {
  return Path.join(dataDir, path);
}

export function readDataFile<T>(path: string): T {
  return JSON.parse(readFileSync(getDataFilePath(path), 'utf8'));
}
