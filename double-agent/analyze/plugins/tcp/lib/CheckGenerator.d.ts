import ITcpProfile from '@double-agent/collect/plugins/tcp/interfaces/IProfile';
export interface IExpectedTcpValues {
    ttl: number[];
    windowSizes: number[];
    options: string[];
}
/**
 * The TTL, TCP window and SYN options a user agent's operating system sends. What is allowed is what its reference
 * profiles sent plus the operating system's known defaults (#220): the tested profile is scored with the same list,
 * read back from the probes.
 */
export default class CheckGenerator {
    readonly ttlChecks: any[];
    readonly winChecks: any[];
    readonly optionChecks: any[];
    private readonly profile;
    private readonly expected;
    constructor(profile: ITcpProfile, expected: IExpectedTcpValues);
    private extractOptionChecks;
    private extractTtlChecks;
    private extractWindowSizeChecks;
}
/**
 * The known defaults of the user agent's operating system, plus what the references sent. An operating system
 * outside the table gets only the references' values (no check without any).
 */
export declare function expectedTcpValues(userAgentId: string, references?: ITcpProfile[]): IExpectedTcpValues;
export declare const expectedOptionOrders: {
    'mac-os': string;
    linux: string;
    windows: string;
};
