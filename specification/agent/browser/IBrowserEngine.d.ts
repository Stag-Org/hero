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
    isVirtualDisplay?: boolean;
    isHeadlessNew?: boolean;
    useRemoteDebuggingPort?: boolean;
    env?: Record<string, string>;
    verifyLaunchable?(): Promise<any>;
}
