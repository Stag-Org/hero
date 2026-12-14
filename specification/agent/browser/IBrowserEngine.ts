export default interface IBrowserEngine {
  name: string;
  fullVersion: string;
  executablePath: string;
  executablePathEnvVar: string;
  launchArguments: string[];
  isInstalled: boolean;
  userDataDir?: string;
  doesBrowserAnimateScrolling?: boolean;

  isHeaded?: boolean;
  // headed on an Xvfb display Hero starts (see IBrowserUserConfig.displayMode)
  isVirtualDisplay?: boolean;
  isHeadlessNew?: boolean;
  useRemoteDebuggingPort?: boolean;
  verifyLaunchable?(): Promise<any>;
}
