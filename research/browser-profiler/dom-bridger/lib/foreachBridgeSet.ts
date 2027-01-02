import * as Fs from 'fs';
import * as Path from 'path';
import BrowserProfiler from '@stag-org/unblocked-browser-profiler';
import { gunzipSync } from 'zlib';
import { extractDirGroupsMap } from './BridgeUtils';
import IBridgeType from '../interfaces/IBridgeType';

// About 1% of the BrowserStack dumps (2024 and 2025) were cut off when they were saved, and can't be recorded again
const maxTruncatedShare = 0.1;

export default function foreachBridgeSet(
  protocol: 'http' | 'https',
  bridge: [IBridgeType, IBridgeType],
  runFn: (key: string, dom1: any, dom2) => void,
): void {
  const baseDomsDir = Path.resolve(BrowserProfiler.dataDir, 'profiled-doms');
  const dirGroupsMap = extractDirGroupsMap(bridge, baseDomsDir);

  for (const key of Object.keys(dirGroupsMap)) {
    const fileNamesBySource = dirGroupsMap[key];
    if (bridge[0] !== bridge[1] && Object.keys(fileNamesBySource).length !== 2) {
      // BrowserStack drives headed Chrome with DevTools only, and Docker headless Chrome only: most have no pair
      console.log('NO PAIR: ', key, Object.values(fileNamesBySource));
      delete dirGroupsMap[key];
    }
  }
  if (!Object.keys(dirGroupsMap).length) {
    throw new Error(`No paired profiles for ${bridge.join(' to ')}`);
  }

  const keys = Object.keys(dirGroupsMap);
  const truncated: string[] = [];
  for (const key of keys) {
    const dirName1 = dirGroupsMap[key][bridge[0]];
    const dirName2 = dirGroupsMap[key][bridge[1]];

    const fileName1 = `browser-dom-environment--${protocol}--1.json.gz`;
    const fileName2 = `browser-dom-environment--${protocol}--${
      bridge[0] === bridge[1] ? '2' : '1'
    }.json.gz`;

    const domDir1 = Path.join(baseDomsDir, dirName1);
    const domDir2 = Path.join(baseDomsDir, dirName2);
    try {
      const { data: dom1 } = JSON.parse(
        gunzipSync(Fs.readFileSync(`${domDir1}/${fileName1}`)).toString(),
      );
      const { data: dom2 } = JSON.parse(
        gunzipSync(Fs.readFileSync(`${domDir2}/${fileName2}`)).toString(),
      );

      const fileName =
        bridge[0] === bridge[1] ? fileName1.replace('--1.json.gz', '--(1|2).json') : fileName1;
      const fileKey = `${key}/${fileName}`;
      runFn(fileKey, dom1, dom2);
    } catch (err) {
      // the gzip stream ends early
      if (err.code === 'Z_BUF_ERROR') {
        console.log('TRUNCATED, SKIPPED: ', key);
        truncated.push(key);
        continue;
      }
      throw new Error('Failed to process ' + domDir1 + ' and ' + domDir2 + ': ' + String(err));
    }
  }
  if (truncated.length > keys.length * maxTruncatedShare) {
    throw new Error(
      `${truncated.length} of ${keys.length} ${bridge.join(' to ')} pairs have a truncated dump: ${truncated.join(', ')}`,
    );
  }
}
