import { TypedEventEmitter } from '../lib/eventUtils';
export default class UlixeeHostsConfig extends TypedEventEmitter<{
    change: void;
}> {
    #private;
    readonly directoryPath: string;
    private static current?;
    static get global(): UlixeeHostsConfig;
    hostByVersion: IUlixeeHostsConfig['hostByVersion'];
    private get configPath();
    constructor(directoryPath: string);
    /**
     * Registers the Core serving a version on this machine (or removes it, with host null). A token is
     * stored with it, so clients can connect without one in code; the file is then readable only by
     * this user.
     */
    setVersionHost(version: string, host: string | null, authToken?: string): void;
    hasHosts(): boolean;
    getVersionHost(version: string): string | null;
    getVersionHostConfig(version: string): IUlixeeHostConfig | null;
    checkLocalVersionHost(version: string, host: string | null): Promise<string | null>;
    private reload;
    private save;
}
export interface IUlixeeHostsConfig {
    hostByVersion: {
        [version: string]: IUlixeeHostConfig;
    };
}
export interface IUlixeeHostConfig {
    host: string;
    nodePath: string;
    /** Written by Ulixee Hero and Ulixee Cloud only; this fork doesn't set it. */
    cloudModulePath?: string;
    /** The token the Core's CoreServer requires (written by `hero-core start`). */
    authToken?: string;
}
