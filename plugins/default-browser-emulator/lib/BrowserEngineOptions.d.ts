import IBrowserEngineOption from '@stag-org/unblocked-specification/agent/browser/IBrowserEngineOption';
import { IVersion } from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import DataLoader from './DataLoader';
type IBrowserEngineOptionAndVersion = IBrowserEngineOption & {
    version: IVersion;
};
export default class BrowserEngineOptions {
    private dataLoader;
    readonly default: IBrowserEngineOptionAndVersion | undefined;
    readonly installedOptions: IBrowserEngineOptionAndVersion[];
    private browserIdsNeedingDataFiles;
    constructor(dataLoader: DataLoader, defaultBrowserId: string | undefined);
    private getInstalled;
    private checkForInstalled;
    static latestFullVersion(option: IBrowserEngineOption): string;
}
export {};
