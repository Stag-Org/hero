import { URL } from 'url';
import { ISessionSummary } from '@stag-org/hero-interfaces/ICorePlugin';
import ICorePluginCreateOptions from '@stag-org/hero-interfaces/ICorePluginCreateOptions';
import IBlockAdsOptions from '@stag-org/hero-interfaces/IBlockAdsOptions';
import CorePlugin from '@stag-org/hero-plugin-utils/lib/CorePlugin';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { IInterceptDecision, IInterceptRequestDetails } from '@stag-org/unblocked-specification/agent/hooks/INetworkHooks';
export default class AdBlockerCorePlugin extends CorePlugin {
    static id: any;
    /**
     * Download the lists again when they are older than this many hours (in the background, when a session that
     * blocks ads starts). Defaults to never: Core then makes no request of its own. Env: ULX_AD_BLOCK_REFRESH_HOURS.
     */
    static refreshHours: number;
    /** How many requests this session blocked. */
    blockedCount: number;
    private readonly countedRequests;
    private readonly engine;
    private readonly allow;
    private readonly request;
    constructor(createOptions: ICorePluginCreateOptions<IBlockAdsOptions>);
    shouldInterceptRequest(url: URL, resourceType?: IResourceType, details?: IInterceptRequestDetails): IInterceptDecision | false;
    static shouldActivate(_profile: IEmulationProfile, sessionSummary: ISessionSummary, customConfig?: IBlockAdsOptions): boolean;
    private static getOptions;
}
