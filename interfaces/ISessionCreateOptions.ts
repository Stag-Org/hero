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
  // the sessionToken of the session to resume. Not needed by the connection that created that session.
  resumeSessionToken?: string;
  resumeSessionStartLocation?: 'currentLocation' | 'sessionStart';
  replaySessionId?: string;
  // the sessionToken of the session to replay. Not needed by the connection that created that session.
  replaySessionToken?: string;
  mode?: 'development' | 'multiverse' | 'production' | 'timetravel' | 'browserless';
  userAgent?: string;
  scriptInvocationMeta?: IScriptInvocationMeta;
  userProfile?: IUserProfile;
  input?: any;

  dependencyMap?: { [clientPluginId: string]: string[] };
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
  // Config use to configure all unblocked, and hero core plugins
  pluginConfigs?: PluginConfigs;
  unblockedPlugins?: IUnblockedPluginClass[];
}
