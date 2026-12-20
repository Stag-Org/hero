import * as Fs from 'fs';
import * as Path from 'path';
import Plugin from './Plugin';

export const pluginsDir = Path.resolve(__dirname, '../plugins');

export default function getAllPlugins(print = false, filter?: string[]): Plugin[] {
  const plugins: Plugin[] = [];

  for (const pluginDirName of Fs.readdirSync(pluginsDir)) {
    const pluginDir = Path.join(pluginsDir, pluginDirName);
    if (pluginDirName === '.DS_Store') continue;
    if (!Fs.statSync(pluginDir).isDirectory()) continue;
    if (filter && !filter.includes(pluginDirName)) continue;
    // if (pluginDirName !== 'browser-fingerprints') continue;

    // a plugin that fails to load would leave its checks unscored, which reads as passing them (#217)
    let AnalyzePlugin: any;
    try {
      // eslint-disable-next-line global-require,import/no-dynamic-require
      AnalyzePlugin = require(pluginDir)?.default;
    } catch (err) {
      throw new Error(
        `The DoubleAgent analyze plugin ${pluginDirName} failed to load: ${err.stack ?? err}`,
      );
    }
    if (AnalyzePlugin) {
      plugins.push(new AnalyzePlugin(pluginDir));
    }
  }

  if (print) {
    console.log(
      'Analyze Plugins Activated',
      plugins.map(x => `${x ? '✓' : 'x'} ${x.id} - ${x.summary}`),
    );
  }

  return plugins;
}
