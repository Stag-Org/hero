import { loadEnv } from '@stag-org/commons/lib/envUtils';
import * as Path from 'path';
import * as Paths from './paths.json';

loadEnv(Path.resolve(__dirname, '..'));

// DA_PROBES_DATA_DIR points a run at probes it generated itself, leaving the probe-data submodule untouched
export const probesDataDir = process.env.DA_PROBES_DATA_DIR
  ? Path.resolve(process.env.DA_PROBES_DATA_DIR)
  : Path.resolve(__dirname, Paths['probe-data']);
export const rootDir = Path.resolve(__dirname, Paths.root);
