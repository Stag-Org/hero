import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IUnblockedPlugins from '@stag-org/unblocked-specification/plugin/IUnblockedPlugins';
import IUnblockedPlugin, { IUnblockedPluginClass, PluginConfigs } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import type Protocol from 'devtools-protocol';
import { URL } from 'url';
import { IInteractionGroups, IInteractionStep } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import IInteractionsHelper from '@stag-org/unblocked-specification/agent/interact/IInteractionsHelper';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IHttp2ConnectSettings from '@stag-org/unblocked-specification/agent/net/IHttp2ConnectSettings';
import IBrowserContext from '@stag-org/unblocked-specification/agent/browser/IBrowserContext';
import { IWorker } from '@stag-org/unblocked-specification/agent/browser/IWorker';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IBrowser from '@stag-org/unblocked-specification/agent/browser/IBrowser';
import IBrowserUserConfig from '@stag-org/unblocked-specification/agent/browser/IBrowserUserConfig';
import IHttpSocketAgent from '@stag-org/unblocked-specification/agent/net/IHttpSocketAgent';
import ITlsSettings from '@stag-org/unblocked-specification/agent/net/ITlsSettings';
import ITcpSettings from '@stag-org/unblocked-specification/agent/net/ITcpSettings';
import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import IPoint from '@stag-org/unblocked-specification/agent/browser/IPoint';
import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { IHooksProvider } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import { IInterceptDecision, IInterceptRequestDetails } from '@stag-org/unblocked-specification/agent/hooks/INetworkHooks';
import { IncomingMessage, ServerResponse } from 'http';
import { Http2ServerRequest, Http2ServerResponse } from 'http2';
export default class Plugins implements IUnblockedPlugins {
    profile: IEmulationProfile;
    isStarted: boolean;
    get hasHooks(): boolean;
    readonly instances: IUnblockedPlugin[];
    private readonly configuring;
    private hooksByName;
    constructor(emulationProfile: IEmulationProfile, pluginClasses?: IUnblockedPluginClass[], pluginConfigs?: PluginConfigs);
    /**
     * Resolves once every plugin's configure has finished, including an asynchronous one, so the
     * agent never starts a plugin before it is configured (#202). A configure that fails is logged.
     */
    waitForConfigured(): Promise<void>;
    hook(hooksToAdd: IHooksProvider, runConfigure?: boolean): void;
    onClose(): void;
    addDomOverride(runOn: 'page' | 'worker', script: string, args: Record<string, any> & {
        callbackName?: string;
    }, callback?: (data: string, frame: IFrame) => any): boolean;
    playInteractions(interactionGroups: IInteractionGroups, runFn: (interaction: IInteractionStep) => Promise<void>, helper: IInteractionsHelper): Promise<void>;
    adjustStartingMousePoint(point: IPoint, helper: IInteractionsHelper): Promise<void>;
    configure(profile: IEmulationProfile): Promise<void>;
    onNewBrowser(browser: IBrowser, launchArgs: IBrowserUserConfig): Promise<void>;
    onNewPage(page: IPage): Promise<void>;
    onNewFrameProcess(frame: IFrame): Promise<any>;
    onNewWorker(worker: IWorker): Promise<void>;
    onNewBrowserContext(context: IBrowserContext): Promise<void>;
    onDevtoolsPanelAttached(devtoolsSession: IDevtoolsSession, targetInfo?: Protocol.Target.TargetInfo): Promise<any>;
    onDevtoolsPanelDetached(devtoolsSession: IDevtoolsSession): Promise<any>;
    onDnsConfiguration(settings: IDnsSettings): void;
    onTcpConfiguration(settings: ITcpSettings): void;
    onTlsConfiguration(settings: ITlsSettings): void;
    onHttpAgentInitialized(agent: IHttpSocketAgent | null): Promise<void>;
    onHttp2SessionConnect(resource: IHttpResourceLoadDetails, settings: IHttp2ConnectSettings): Promise<void>;
    shouldInterceptRequest(url: URL, resourceTypeIfKnown?: IResourceType, request?: IInterceptRequestDetails): Promise<boolean | IInterceptDecision>;
    handleInterceptedRequest(url: URL, type: IResourceType, request: IncomingMessage | Http2ServerRequest, response: ServerResponse | Http2ServerResponse): Promise<boolean>;
    beforeHttpRequest(resource: IHttpResourceLoadDetails): Promise<void>;
    beforeHttpRequestBody(resource: IHttpResourceLoadDetails): Promise<void>;
    beforeHttpResponse(resource: IHttpResourceLoadDetails): Promise<any>;
    beforeHttpResponseBody(resource: IHttpResourceLoadDetails): Promise<void>;
    afterHttpResponse(resource: IHttpResourceLoadDetails): Promise<any>;
    websiteHasFirstPartyInteraction(url: URL): Promise<void>;
    private trackConfigure;
}
