import * as Path from 'path';
import Plugin, { IResultFlag } from '../lib/Plugin';

/**
 * Probes from the reference profiles, then the flags for one tested profile (as DoubleAgent scores a browser).
 */
export function scoreAgainst<T extends Plugin>(
  PluginClass: new (dir: string) => T,
  pluginId: string,
  references: any[],
  tested: any,
): IResultFlag[] {
  const plugin = new PluginClass(Path.resolve(__dirname, '../plugins', pluginId));
  plugin.initialize(references.map(clone));
  return plugin.runIndividual(clone(tested));
}

// the check generators change the profiles they read (eg the DOM endpoint extraction)
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}
