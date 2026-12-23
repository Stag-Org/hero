import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import IBrowserData, { IDataBrowserConfig, IDataClienthello, IDataCodecs, IDataDomPolyfill, IDataWorkerDomPolyfill, IDataFonts, IDataHeaders, IDataHttp2Settings, IDataSpeechVoices, IDataUserAgentHints, IDataWindowChrome, IDataWindowFraming, IDataWindowNavigator } from '../interfaces/IBrowserData';
import DataLoader from './DataLoader';
export default class BrowserData implements IBrowserData {
    static localOsMeta: {
        name: string;
        version: string;
    };
    private readonly dataLoader;
    private readonly baseDataDir;
    private readonly osDataDir;
    private domPolyfillFilename?;
    private workerDomPolyfillFilename?;
    constructor(dataLoader: DataLoader, userAgentOption: IUserAgentOption);
    get pkg(): any;
    get headers(): IDataHeaders;
    get windowBaseFraming(): IDataWindowFraming;
    get browserConfig(): IDataBrowserConfig;
    get clienthello(): IDataClienthello;
    get codecs(): IDataCodecs;
    get userAgentHints(): IDataUserAgentHints | undefined;
    get speech(): IDataSpeechVoices;
    get fonts(): IDataFonts;
    get http2Settings(): IDataHttp2Settings;
    get windowChrome(): IDataWindowChrome | undefined;
    get windowFraming(): IDataWindowFraming;
    get windowNavigator(): IDataWindowNavigator;
    /**
     * The workers' polyfill for this host (#271): dom-polyfill-workers-when-runtime-<os>[-<version>].json, made from the
     * hosts whose workers are profiled (Linux; macOS by version, #305). The closest version to this host's is used.
     */
    get workerDomPolyfill(): IDataWorkerDomPolyfill | undefined;
    get domPolyfill(): IDataDomPolyfill | undefined;
}
export declare function extractPolyfillFilename(dataDir: string, prefix: string): string;
export declare function createOsId(userAgentOption: IUserAgentOption): string;
export declare function createBrowserId(userAgentOption: IUserAgentOption): string;
