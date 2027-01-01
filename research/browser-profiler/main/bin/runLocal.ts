#!/usr/bin/env node
/**
 * Installation on a mac:
 *
 * crontab -e
 *
 * wake computer:
 * sudo pmset repeat wakeorpoweron MTWRFSU 06:00:00
 *
 * add an entry
 * 1 6 * * * cd $HOME/Projects/ulixee/hero/browser-profiler/build/ && pnpm exec runLocal
 */
import '@stag-org/commons/lib/SourceMapSupport';
import { execFileSync } from 'child_process';
import runLocalDoms from '../scripts/runLocalDoms';
import { profileDataDir } from '../paths';

(async function runLocal(): Promise<void> {
  console.log('Pulling latest from Profile Data');
  execFileSync('git', ['pull', '--ff-only'], { cwd: profileDataDir, stdio: 'inherit' });
  await runLocalDoms(false, true, true);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
