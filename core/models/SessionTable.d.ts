import { Database as SqliteDatabase } from 'better-sqlite3';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import IHeroMeta from '@stag-org/hero-interfaces/IHeroMeta';
import IScriptInvocationMeta from '@stag-org/hero-interfaces/IScriptInvocationMeta';
export default class SessionTable extends SqliteTable<ISessionRecord> {
    private id?;
    private heroMeta;
    constructor(db: SqliteDatabase);
    getHeroMeta(): IHeroMeta;
    insert(configuration: IHeroMeta, startDate: number, scriptInvocationMeta: IScriptInvocationMeta | undefined, deviceProfile: IDeviceProfile | undefined, createSessionOptions: Omit<ISessionCreateOptions, keyof IHeroMeta>, sessionTokenHash?: string): void;
    updateConfiguration(configuration: IHeroMeta): void;
    close(closeDate: number): void;
    get(): ISessionRecord | null;
}
export interface ISessionRecord {
    id: string;
    name: string;
    renderingEngine: string;
    renderingEngineVersion: string;
    browserName: string;
    browserFullVersion: string;
    operatingSystemName: string;
    operatingSystemVersion: string;
    startDate: number;
    closeDate: number;
    scriptProductId: string;
    scriptVersion: string;
    scriptRunId: string;
    scriptRuntime: string;
    workingDirectory: string;
    scriptEntrypoint: string;
    scriptEntrypointFunction: string;
    scriptExecPath: string;
    scriptExecArgv: string[];
    userAgentString: string;
    windowNavigatorPlatform: string;
    uaClientHintsPlatformVersion: string;
    viewport?: IViewport;
    timezoneId: string;
    locale: string;
    publicIp?: string;
    proxyIp?: string;
    deviceProfile?: IDeviceProfile;
    createSessionOptions: ISessionCreateOptions;
    sessionTokenHash?: string;
}
