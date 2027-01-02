import UserAgent from '@stag-org/real-user-agents/lib/UserAgent';
export default class UserAgentSelector {
    readonly userAgentSelector: string;
    private readonly selectors;
    constructor(userAgentSelector: string);
    isMatch(userAgent: UserAgent): boolean;
    /** The stable patches of a matching user agent that the selector accepts: it can name a full browser version. */
    matchingPatches(userAgent: UserAgent): number[];
    private browserVersions;
    private extractUserAgentSelectors;
    private operatingSystemVersion;
    private cleanupName;
}
