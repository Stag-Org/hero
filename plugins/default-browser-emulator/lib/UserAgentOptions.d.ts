import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import UserAgent from '@stag-org/real-user-agents/lib/UserAgent';
import DataLoader from './DataLoader';
import UserAgentSelector from './UserAgentSelector';
import BrowserEngineOptions from './BrowserEngineOptions';
export default class UserAgentOptions {
    protected dataLoader: DataLoader;
    protected browserEngineOptions: BrowserEngineOptions;
    private static parsedCached;
    private installedUserAgentOptions?;
    private readonly defaultBrowserUserAgentOptions;
    get installedOptions(): UserAgent[];
    constructor(dataLoader: DataLoader, browserEngineOptions: BrowserEngineOptions);
    getDefaultAgentOption(): IUserAgentOption;
    hasDataSupport(userAgentOption: IUserAgentOption): boolean;
    findClosestInstalledToUserAgentString(userAgentString: string): IUserAgentOption;
    findClosestInstalled(userAgent: IUserAgentOption): IUserAgentOption;
    findWithSelector(selectors: UserAgentSelector): IUserAgentOption | null;
    /**
     * Chrome's user agent strings end in N.0.0.0. Its client hints still have the full version, so take a real one.
     */
    private fillReducedVersion;
    private static parse;
    private static parseUncached;
    private static random;
    private static convertToUserAgentOption;
    private static pickPlatformVersion;
    private static canTrustOsVersionForAgentString;
    private static replaceOperatingSystem;
    private static chooseOsPatchValue;
}
