import { IEmulationOptions } from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import {
  IUnblockedPluginClass,
  PluginConfigs,
} from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import IUserProfile from './IUserProfile';
import ISessionOptions from './ISessionOptions';
import IScriptInvocationMeta from './IScriptInvocationMeta';
import IJsWorld from './IJsWorld';
import IBlockAdsOptions from './IBlockAdsOptions';

export default interface ISessionCreateOptions extends ISessionOptions, IEmulationOptions {
  sessionId?: string;
  // the sessionToken of the stored session whose sessionId this reuses. Not needed by the connection that created it.
  sessionToken?: string;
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
  /**
   * Block ad and tracker requests with filter lists (EasyList syntax), before they reach the network. Off by
   * default. A blocked request fails as it would with a browser content blocker. Needs the lists downloaded where
   * Core runs: `pnpm exec hero-ad-blocker update`.
   */
  blockAds?: boolean | IBlockAdsOptions;
  /**
   * Report each page's own console messages, as the tab's `console` event and in the session's page logs. Off by
   * default. Turning it on can get a session detected: it switches on Chrome's Console domain, which a real browser
   * never has, and a page may be able to tell.
   */
  pageConsole?: boolean;
  // Config use to configure all unblocked, and hero core plugins
  pluginConfigs?: PluginConfigs;
  unblockedPlugins?: IUnblockedPluginClass[];
}
