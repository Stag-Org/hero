export default class ProbesGenerator {
    private profilePathsMap;
    private totalChecks;
    private layers;
    private plugins;
    constructor(profilesDir: string, userAgentIdsToUse?: string[]);
    run(): void;
    /**
     * Writes the probes into a copy of the probe data, which replaces it only once every plugin has saved its files:
     * a failure leaves the current probes as they were.
     */
    save(): Promise<void>;
    private saveTo;
    private validate;
    private getProfiles;
}
