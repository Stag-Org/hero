import { randomUUID } from 'crypto';
import * as Os from 'os';
import * as Path from 'path';

/**
 * DoubleAgent's config reads its settings when it is first imported, so import this module before any
 * @double-agent module. Cleanup must be confined to a child unique to this run.
 *
 * - DA_PROBES_DATA_DIR: parent for this run's temporary output, so the
 *   probe-data submodule stays untouched.
 * - DA_PROFILES_DATA_DIR: a clone of Stag-Org/browser-profile-data (DoubleAgent's default is a folder named
 *   browser-profile-data next to this repository).
 * - STUN_PORT: DoubleAgent's own STUN server (UDP). Without it, the WebRTC page asks Google's.
 */
process.env.DA_PROBES_DATA_DIR = Path.resolve(
  process.env.DA_PROBES_DATA_DIR || Os.tmpdir(),
  'hero-probes-' + randomUUID(),
);
process.env.COLLECT_PORT ??= '3000';
process.env.STUN_PORT ??= '3478';
process.env.DA_COLLECT_CONTROLLER_HOST ??= `http://localhost:${process.env.COLLECT_PORT}`;

export const probesDataDir = process.env.DA_PROBES_DATA_DIR;
