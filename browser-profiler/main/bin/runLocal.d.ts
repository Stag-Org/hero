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
