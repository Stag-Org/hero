import ITcpProfile from '@double-agent/collect/plugins/tcp/interfaces/IProfile';
export default class CheckGenerator {
    readonly ttlChecks: any[];
    readonly winChecks: any[];
    readonly optionChecks: any[];
    private readonly profile;
    constructor(profile: ITcpProfile);
    private extractOptionChecks;
    private extractTtlChecks;
    private extractWindowSizeChecks;
}
export declare const expectedOptionOrders: {
    'mac-os': string;
    linux: string;
    windows: string;
};
