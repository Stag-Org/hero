import { TypedEventEmitter } from '../lib/eventUtils';
export default class UlixeeHostsConfig extends TypedEventEmitter<{
    change: void;
}> {
    #private;
    readonly directoryPath: string;
    static get global(): UlixeeHostsConfig;
    hostByVersion: IUlixeeHostsConfig['hostByVersion'];
    private get configPath();
    constructor(directoryPath: string);
    setVersionHost(version: string, host: string | null): void;
    hasHosts(): boolean;
    getVersionHost(version: string): string | null;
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
}
