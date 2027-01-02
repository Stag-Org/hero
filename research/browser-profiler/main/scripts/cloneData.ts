import { spawnSync } from 'child_process';
import * as Fs from 'fs';
import BrowserData from '..';

export function cloneData(path = BrowserData.dataDir): void {
  Fs.mkdirSync(path, { recursive: true });
  const result = spawnSync(
    'git',
    ['clone', 'https://github.com/Stag-Org/browser-profile-data', '.'],
    { cwd: path, stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error('Profile clone failed: ' + (result.signal ?? result.status));
}
if (require.main === module) cloneData();
