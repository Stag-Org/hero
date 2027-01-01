import IEmulationProfile, {
  IEmulationOptions,
} from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IUnblockedPlugins from '@stag-org/unblocked-specification/plugin/IUnblockedPlugins';
import IUnblockedPlugin, {
  IUnblockedPluginClass,
  PluginConfigs,
} from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import type Protocol from 'devtools-protocol';
import { URL } from 'url';
import {
  IInteractionGroups,
  IInteractionStep,
} from '@stag-org/unblocked-specification/agent/interact/IInteractions';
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
import {
  IInterceptDecision,
  IInterceptRequestDetails,
} from '@stag-org/unblocked-specification/agent/hooks/INetworkHooks';
import ChromeApp from '@stag-org/chrome-app';
import ChromeEngine from './ChromeEngine';
import Interactor from './Interactor';
import { IncomingMessage, ServerResponse } from 'http';
import { Http2ServerRequest, Http2ServerResponse } from 'http2';

// The emulation settings among an agent's options: only these are copied onto the profile. The browser settings
// stay in profile.options, and no other key of the options can set a key of the profile.
type IEmulationOptionKey = Exclude<keyof IEmulationOptions, keyof IBrowserUserConfig>;
const emulationOptionKeys: Record<IEmulationOptionKey, true> = {
  viewport: true,
  timezoneId: true,
  locale: true,
  upstreamProxyIpMask: true,
  upstreamProxyUseLocalDns: true,
  upstreamProxyUrl: true,
  upstreamProxyExitCheck: true,
  geolocation: true,
  localeFromIp: true,
  geolocationFromIp: true,
  dnsOverTlsProvider: true,
  allowInsecureCertificates: true,
};

export default class Plugins implements IUnblockedPlugins {
  public profile: IEmulationProfile = {};
  public isStarted = false;

  public get hasHooks(): boolean {
    for (const list of Object.values(this.hooksByName)) if (list.length) return true;
    return false;
  }

  public readonly instances: IUnblockedPlugin[] = [];
  private readonly configuring = new Set<Promise<void>>();

  private hooksByName: { [K in keyof IUnblockedPlugin]-?: NonNullable<IUnblockedPlugin[K]>[] } = {
    configure: [],
    onClose: [],
    addDomOverride: [],
    playInteractions: [],
    adjustStartingMousePoint: [],
    onNewBrowser: [],
    onNewBrowserContext: [],
    onDevtoolsPanelAttached: [],
    onNewPage: [],
    onNewFrameProcess: [],
    onNewWorker: [],
    onDevtoolsPanelDetached: [],
    onDnsConfiguration: [],
    onTcpConfiguration: [],
    onTlsConfiguration: [],
    onHttpAgentInitialized: [],
    onHttp2SessionConnect: [],
    shouldInterceptRequest: [],
    handleInterceptedRequest: [],
    beforeHttpRequest: [],
    beforeHttpRequestBody: [],
    beforeHttpResponse: [],
    beforeHttpResponseBody: [],
    afterHttpResponse: [],
    websiteHasFirstPartyInteraction: [],
  };

  constructor(
    emulationProfile: IEmulationProfile,
    pluginClasses?: IUnblockedPluginClass[],
    pluginConfigs: PluginConfigs = {},
  ) {
    this.profile = emulationProfile ?? {};
    this.profile.options ??= {};
    const options = this.profile.options as Record<string, unknown>;
    for (const key of Object.keys(emulationOptionKeys)) {
      if (Object.prototype.hasOwnProperty.call(options, key)) {
        (this.profile as Record<string, unknown>)[key] = options[key];
      }
    }
    pluginClasses ??= [];
    pluginConfigs ??= {};

    if (this.profile.browserEngine instanceof ChromeApp) {
      this.profile.browserEngine = new ChromeEngine(this.profile.browserEngine);
    }

    try {
      for (const Plugin of pluginClasses) {
        const config = pluginConfigs[Plugin.id];
        let plugin: IUnblockedPlugin<any>;
        // true shortcircuits and doesn't check shouldActivate
        if (config === true) {
          plugin = new Plugin(this.profile);
        } else if (config === false || Plugin.shouldActivate?.(this.profile, config) === false) {
          continue;
        } else {
          plugin = new Plugin(this.profile, config);
        }

        this.instances.push(plugin);
        this.hook(plugin, false);
      }
    } catch (error) {
      this.onClose();
      throw error;
    }

    if (!this.profile.browserEngine && !this.instances.length) {
      try {
        this.profile.browserEngine = ChromeEngine.default();
      } catch {
        this.profile.logger?.warn('Default Chrome Browser could not be found', {
          packageId: ChromeEngine.defaultPackageName,
        });
      }
    }

    this.trackConfigure(this.configure(this.profile));
  }

  /**
   * Resolves once every plugin's configure has finished, including an asynchronous one, so the
   * agent never starts a plugin before it is configured (#202). A configure that fails is logged.
   */
  public async waitForConfigured(): Promise<void> {
    // Keep pending hooks visible to every concurrent waiter, including late registrations.
    while (this.configuring.size) {
      const pending = [...this.configuring];
      await Promise.all(pending);
      for (const hook of pending) this.configuring.delete(hook);
    }
  }

  public hook(hooksToAdd: IHooksProvider, runConfigure = true): void {
    for (const name in this.hooksByName) {
      if (!(name in hooksToAdd)) {
        continue;
      }
      type IAnyHook = (...args: unknown[]) => unknown;
      const hook = (hooksToAdd as unknown as Record<string, IAnyHook | undefined>)[name];
      if (hook === undefined) continue;
      const callbackFn = hook.bind(hooksToAdd);
      (this.hooksByName as unknown as Record<string, IAnyHook[]>)[name].push(callbackFn);
      if (runConfigure && name === 'configure' && !this.isStarted) {
        const result = callbackFn(this.profile) as Promise<void> | void;
        if (result && typeof result.then === 'function') this.trackConfigure(result);
      }
    }
  }

  public onClose(): void {
    for (const close of this.hooksByName.onClose.splice(0)) {
      try {
        close();
      } catch (error) {
        this.profile?.logger?.warn('Plugins.closeError', { error });
      }
    }
    this.instances.length = 0;
    // drop the profile (and the objects it holds) when the agent closes; nothing reads it afterwards
    this.profile = null as unknown as IEmulationProfile;
  }

  public addDomOverride(
    runOn: 'page' | 'worker',
    script: string,
    args: Record<string, any> & { callbackName?: string },
    callback?: (data: string, frame: IFrame) => any,
  ): boolean {
    // delegate to first plugin implementing addDomOverride
    for (const plugin of this.instances) {
      if (plugin.addDomOverride?.(runOn, script, args, callback)) {
        return true;
      }
    }
    return false;
  }

  // INTERACTIONS

  public async playInteractions(
    interactionGroups: IInteractionGroups,
    runFn: (interaction: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
  ): Promise<void> {
    if (this.hooksByName.playInteractions.length) {
      const playFn =
        this.hooksByName.playInteractions[this.hooksByName.playInteractions.length - 1];
      await playFn(interactionGroups, runFn, helper);
    } else {
      await Interactor.defaultPlayInteractions(interactionGroups, runFn);
    }
  }

  public async adjustStartingMousePoint(point: IPoint, helper: IInteractionsHelper): Promise<void> {
    for (const fn of this.hooksByName.adjustStartingMousePoint) {
      await fn(point, helper);
    }
  }

  // BROWSER EMULATORS

  public async configure(profile: IEmulationProfile): Promise<void> {
    // A synchronous throw must not skip later plugins, and an early rejection
    // must not release startup while another hook is still configuring.
    const results = await Promise.allSettled(
      this.hooksByName.configure.map(async fn => fn(profile)),
    );
    const failure = results.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  public async onNewBrowser(browser: IBrowser, launchArgs: IBrowserUserConfig): Promise<void> {
    this.isStarted = true;
    await Promise.all(this.hooksByName.onNewBrowser.map(fn => fn(browser, launchArgs)));
  }

  public async onNewPage(page: IPage): Promise<void> {
    await Promise.all(this.hooksByName.onNewPage.map(fn => fn(page)));
  }

  public async onNewFrameProcess(frame: IFrame): Promise<any> {
    await Promise.all(this.hooksByName.onNewFrameProcess.map(fn => fn(frame)));
  }

  public async onNewWorker(worker: IWorker): Promise<void> {
    await Promise.all(this.hooksByName.onNewWorker.map(fn => fn(worker)));
  }

  public async onNewBrowserContext(context: IBrowserContext): Promise<void> {
    this.isStarted = true;
    await Promise.all(this.hooksByName.onNewBrowserContext.map(fn => fn(context)));
  }

  public async onDevtoolsPanelAttached(
    devtoolsSession: IDevtoolsSession,
    targetInfo?: Protocol.Target.TargetInfo,
  ): Promise<any> {
    await Promise.all(
      this.hooksByName.onDevtoolsPanelAttached.map(fn => fn(devtoolsSession, targetInfo)),
    );
  }

  public async onDevtoolsPanelDetached(devtoolsSession: IDevtoolsSession): Promise<any> {
    await Promise.all(this.hooksByName.onDevtoolsPanelDetached.map(fn => fn(devtoolsSession)));
  }

  // NETWORK

  public onDnsConfiguration(settings: IDnsSettings): void {
    for (const fn of this.hooksByName.onDnsConfiguration) void fn(settings);
  }

  public onTcpConfiguration(settings: ITcpSettings): void {
    for (const fn of this.hooksByName.onTcpConfiguration) void fn(settings);
  }

  public onTlsConfiguration(settings: ITlsSettings): void {
    for (const fn of this.hooksByName.onTlsConfiguration) void fn(settings);
  }

  public async onHttpAgentInitialized(agent: IHttpSocketAgent | null): Promise<void> {
    await Promise.all(this.hooksByName.onHttpAgentInitialized.map(fn => fn(agent)));
  }

  public async onHttp2SessionConnect(
    resource: IHttpResourceLoadDetails,
    settings: IHttp2ConnectSettings,
  ): Promise<void> {
    await Promise.all(this.hooksByName.onHttp2SessionConnect.map(fn => fn(resource, settings)));
  }

  public async shouldInterceptRequest(
    url: URL,
    resourceTypeIfKnown?: IResourceType,
    request?: IInterceptRequestDetails,
  ): Promise<boolean | IInterceptDecision> {
    for (const hook of this.hooksByName.shouldInterceptRequest) {
      const decision = await hook(url, resourceTypeIfKnown, request);
      if (decision) return decision;
    }
    return false;
  }

  public async handleInterceptedRequest(
    url: URL,
    type: IResourceType,
    request: IncomingMessage | Http2ServerRequest,
    response: ServerResponse | Http2ServerResponse,
  ): Promise<boolean> {
    for (const fn of this.hooksByName.handleInterceptedRequest) {
      if (await fn(url, type, request, response)) {
        return true;
      }
    }
    return false;
  }

  public async beforeHttpRequest(resource: IHttpResourceLoadDetails): Promise<void> {
    await Promise.all(this.hooksByName.beforeHttpRequest.map(fn => fn(resource)));
  }

  public async beforeHttpRequestBody(resource: IHttpResourceLoadDetails): Promise<void> {
    for (const fn of this.hooksByName.beforeHttpRequestBody) await fn(resource);
  }

  public async beforeHttpResponse(resource: IHttpResourceLoadDetails): Promise<any> {
    await Promise.all(this.hooksByName.beforeHttpResponse.map(fn => fn(resource)));
  }

  public async beforeHttpResponseBody(resource: IHttpResourceLoadDetails): Promise<void> {
    for (const fn of this.hooksByName.beforeHttpResponseBody) await fn(resource);
  }

  public async afterHttpResponse(resource: IHttpResourceLoadDetails): Promise<any> {
    await Promise.all(this.hooksByName.afterHttpResponse.map(fn => fn(resource)));
  }

  public websiteHasFirstPartyInteraction(url: URL): void {
    for (const fn of this.hooksByName.websiteHasFirstPartyInteraction) void fn(url);
  }

  private trackConfigure(promise: Promise<unknown>): void {
    this.configuring.add(
      promise.then(
        () => undefined,
        error => {
          this.profile?.logger?.warn('Plugins.configureError', { error });
        },
      ),
    );
  }
}
