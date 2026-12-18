import Plugin, { IResultFlag } from '../lib/Plugin';
/**
 * Probes from the reference profiles, then the flags for one tested profile (as DoubleAgent scores a browser).
 */
export declare function scoreAgainst<T extends Plugin>(PluginClass: new (dir: string) => T, pluginId: string, references: any[], tested: any): IResultFlag[];
export declare function clone<T>(value: T): T;
