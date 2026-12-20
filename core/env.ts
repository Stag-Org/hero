import AgentEnv, { parseDisplayMode } from '@stag-org/unblocked-agent/env';
import { loadEnv, parseEnvBool, parseEnvPath } from '@stag-org/commons/lib/envUtils';

loadEnv(__dirname);
const env = process.env;
if (env.ULX_DATA_DIR) env.ULX_DATA_DIR = parseEnvPath(env.ULX_DATA_DIR);

export default {
  disableMitm: parseEnvBool(env.ULX_DISABLE_MITM) ?? AgentEnv.disableMitm,
  showChrome: parseEnvBool(env.ULX_SHOW_CHROME) ?? AgentEnv.showChrome,
  displayMode: parseDisplayMode(env.ULX_DISPLAY_MODE) ?? AgentEnv.displayMode,
  noChromeSandbox: parseEnvBool(env.ULX_NO_CHROME_SANDBOX) ?? AgentEnv.noChromeSandbox,
  disableGpu: parseEnvBool(env.ULX_DISABLE_GPU) ?? AgentEnv.disableGpu,
  enableSqliteWal: parseEnvBool(env.ULX_ENABLE_SQLITE_WAL) ?? false,
  disableSessionPersistence: parseEnvBool(env.ULX_DISABLE_SESSION_PERSISTENCE),
  dataDir: env.ULX_DATA_DIR,
  // the operator switches of HeroCore (HeroCore.allowClientLaunchOptions and so on). A value set in code wins.
  allowDynamicPluginLoading: parseEnvBool(env.ULX_ALLOW_DYNAMIC_PLUGIN_LOADING),
  allowSessionDbDirectoryOutsideDataDir: parseEnvBool(
    env.ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR,
  ),
  allowExtensionsOutsideDataDir: parseEnvBool(env.ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR),
  allowSessionAccessFromAnyConnection: parseEnvBool(
    env.ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION,
  ),
  allowClientLaunchOptions: parseEnvBool(env.ULX_ALLOW_CLIENT_LAUNCH_OPTIONS),
  allowAnyNavigationScheme: parseEnvBool(env.ULX_ALLOW_ANY_NAVIGATION_SCHEME),
};
