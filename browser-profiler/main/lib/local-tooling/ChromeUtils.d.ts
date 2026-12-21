/**
 * Returns a url that Docker can download the Linux Chrome tarball from without credentials.
 * Stag-Org/chrome-versions is private, so with a token this resolves the GitHub API asset url
 * to the short-lived signed storage url it redirects to (valid for a few minutes).
 */
export declare function getChromeDownloadUrlForLinux(fullVersion: string): Promise<string>;
export declare function startChromeAndLoadUrl(executablePath: string, url: string, headType: string, automationType: string, majorVersion: number): Promise<void>;
export declare function stopChrome(): Promise<void>;
export declare function getChromeExecutablePath(fullVersion: string): string;
export declare function installChrome(fullVersion: string): Promise<void>;
export declare function navigateDevtoolsToUrl(url: string, developerToolsPort: number): Promise<void>;
