import { loadEnv, parseEnvBool } from '@stag-org/commons/lib/envUtils';

loadEnv(__dirname);
const env = process.env;
const pkgJson = require('./package.json');

export default {
  disableMitm: parseEnvBool(env.ULX_DISABLE_MITM),
  showChrome: parseEnvBool(env.ULX_SHOW_CHROME),
  // headless (default), headed (a window on the current display) or virtual (Hero starts Xvfb)
  displayMode: parseDisplayMode(env.ULX_DISPLAY_MODE),
  // the screen of the virtual display: fits the largest screen Hero emulates
  virtualDisplaySize: parseSize(env.ULX_VIRTUAL_DISPLAY_SIZE, [3840, 2160]),
  noChromeSandbox: parseEnvBool(env.ULX_NO_CHROME_SANDBOX),
  useRemoteDebuggingPort: parseEnvBool(env.ULX_USE_REMOTE_DEBUGGING_PORT),
  disableGpu: parseEnvBool(env.ULX_DISABLE_GPU),
  defaultChromeId:
    env.ULX_DEFAULT_BROWSER_ID ||
    Object.keys(pkgJson.dependencies)
      .find(x => x.match(/^@(stag-org|ulixee)\/chrome-\d+-0$/))
      ?.split('/')
      ?.pop(),
  useRosettaChromeOnMac: parseEnvBool(env.ULX_USE_CHROME_ROSETTA),
};

export function parseDisplayMode(value: string | undefined): 'headless' | 'headed' | 'virtual' | undefined {
  if (!value) return undefined;
  const mode = value.trim().toLowerCase();
  if (mode === 'headless' || mode === 'headed' || mode === 'virtual') return mode;
  throw new Error(`ULX_DISPLAY_MODE must be headless, headed or virtual (got "${value}")`);
}

function parseSize(value: string | undefined, defaultSize: [number, number]): [number, number] {
  if (!value) return defaultSize;
  const match = value.trim().match(/^(\d+)x(\d+)$/);
  if (!match) throw new Error(`ULX_VIRTUAL_DISPLAY_SIZE must look like 3840x2160 (got "${value}")`);
  return [Number(match[1]), Number(match[2])];
}
