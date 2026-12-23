import { IPluginClass } from '@stag-org/hero-interfaces/IPlugin';
import { IPluginType } from '@stag-org/hero-interfaces/IPluginTypes';
import extractPlugins from './extractPlugins';
import filterPlugins from './filterPlugins';

const byPath: { [path: string]: any[] } = {};

export default function requirePlugins<T = IPluginClass>(
  path: string,
  pluginType?: IPluginType,
): T[] {
  if (!byPath[path]) {
    byPath[path] = [];
    // eslint-disable-next-line global-require,import/no-dynamic-require
    byPath[path] = extractPlugins<T>(require(resolvePluginPath(path)));
  }

  return (pluginType ? filterPlugins(byPath[path], pluginType) : byPath[path]) as T[];
}

/**
 * A plugin package is a dependency of the app, not of this package. Node finds it from here only when the
 * install hoists it next to Hero; with an isolated install (pnpm's default) it is found from the app's main
 * module or working directory instead (#59).
 */
function resolvePluginPath(path: string): string {
  try {
    return require.resolve(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
    const appDirs = [require.main?.path, process.cwd()].filter(Boolean) as string[];
    try {
      return require.resolve(path, { paths: appDirs });
    } catch {
      throw error;
    }
  }
}
