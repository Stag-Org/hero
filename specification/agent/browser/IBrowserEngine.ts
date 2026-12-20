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
  // environment variables for the browser process (eg FONTCONFIG_FILE for the claimed system's fonts, #265).
  // Browsers with different values are never shared.
  env?: Record<string, string>;
  verifyLaunchable?(): Promise<any>;
}
