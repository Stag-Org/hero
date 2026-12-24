import { IUserAgentMeta } from '@stag-org/real-user-agents';
import Plugin from '@double-agent/collect/lib/Plugin';
export default class BrowserProfiler {
    static get dataDir(): string;
    static get profilesDir(): string;
    static get profiledDoms(): string;
    static get userAgentIds(): string[];
    static userAgentDir(userAgentId: string): string;
    static init(): void;
    static loadDataFile<T>(relativePath: string): T;
    static extractMetaFromUserAgentId(userAgentId: string): IUserAgentMeta;
    static getProfile<TProfile = any>(pluginId: string, userAgentId: string): TProfile;
    static getProfiles<TProfile = any>(pluginId: string): TProfile[];
    /**
     * Deletes these plugins' profiles, so the next run collects them again. With BROWSER_ID set (eg chrome-158), only
     * that browser's. Profiles from further machines (folders named <userAgentId>@<machine>) are left alone.
     */
    static cleanPluginProfiles(pluginIds: string[]): void;
    static findMissingPlugins(userAgentId: string, plugins: Plugin[]): string[];
    static isMissingPlugins(userAgentId: string, plugins: Plugin[], rerunPluginIds: string[]): boolean;
}
