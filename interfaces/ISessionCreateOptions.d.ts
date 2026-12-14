import { IEmulationOptions } from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { IUnblockedPluginClass, PluginConfigs } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import IUserProfile from './IUserProfile';
import ISessionOptions from './ISessionOptions';
import IScriptInvocationMeta from './IScriptInvocationMeta';
import IJsWorld from './IJsWorld';
export default interface ISessionCreateOptions extends ISessionOptions, IEmulationOptions {
    sessionId?: string;
    sessionName?: string;
    sessionKeepAlive?: boolean;
    sessionPersistence?: boolean;
    sessionDbDirectory?: string;
    resumeSessionId?: string;
    resumeSessionToken?: string;
    resumeSessionStartLocation?: 'currentLocation' | 'sessionStart';
    replaySessionId?: string;
    replaySessionToken?: string;
    mode?: 'development' | 'multiverse' | 'production' | 'timetravel' | 'browserless';
    userAgent?: string;
    scriptInvocationMeta?: IScriptInvocationMeta;
    userProfile?: IUserProfile;
    input?: any;
    dependencyMap?: {
        [clientPluginId: string]: string[];
    };
    corePluginPaths?: string[];
    showChrome?: boolean;
    showChromeAlive?: boolean;
    desktopConnectionId?: string;
    showChromeInteractions?: boolean;
    /**
     * Where getJsValue and executeJs run when a call doesn't say. Defaults to `isolated`, which the page
     * can't observe. `main` restores the earlier behaviour.
     */
    defaultJsWorld?: IJsWorld;
    pluginConfigs?: PluginConfigs;
    unblockedPlugins?: IUnblockedPluginClass[];
}
