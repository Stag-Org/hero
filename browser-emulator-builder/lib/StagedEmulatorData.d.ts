/**
 * Emulator data is generated into staging copies, checked, and only then moved over the real folders (#179). A
 * creator that throws, or output that fails the check, leaves the real data as it was, so the Emulator Data
 * workflow can't commit half a regeneration.
 */
export default class StagedEmulatorData {
    static readonly osFiles: string[];
    static readonly engineOsFiles: string[];
    private readonly stagingRoot;
    private readonly staged;
    /**
     * @param dataDir the emulator data folder. Staging sits next to it (same disk, so the final move is a rename) and
     * outside it (not in the data repository).
     */
    constructor(dataDir: string);
    /**
     * Returns a staging copy of `realDir` to write into.
     */
    stage(realDir: string, options: {
        hasEngine: boolean;
    }): string;
    /**
     * Checks every staged folder, then moves each over its real folder. Throws (and changes nothing) when a check
     * fails.
     */
    commit(): void;
    discard(): void;
    /**
     * Problems with a generated as-chrome-N folder: missing files, or JSON that doesn't parse.
     */
    static validate(dir: string, hasEngine: boolean): string[];
}
