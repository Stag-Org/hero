"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chrome_app_1 = __importDefault(require("@stag-org/chrome-app"));
const ChromeEngine_1 = __importDefault(require("./ChromeEngine"));
const Interactor_1 = __importDefault(require("./Interactor"));
const emulationOptionKeys = {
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
class Plugins {
    get hasHooks() {
        for (const list of Object.values(this.hooksByName))
            if (list.length)
                return true;
        return false;
    }
    constructor(emulationProfile, pluginClasses, pluginConfigs = {}) {
        this.profile = {};
        this.isStarted = false;
        this.instances = [];
        this.configuring = new Set();
        this.hooksByName = {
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
        this.profile = emulationProfile ?? {};
        this.profile.options ??= {};
        const options = this.profile.options;
        for (const key of Object.keys(emulationOptionKeys)) {
            if (Object.prototype.hasOwnProperty.call(options, key)) {
                this.profile[key] = options[key];
            }
        }
        pluginClasses ??= [];
        pluginConfigs ??= {};
        if (this.profile.browserEngine instanceof chrome_app_1.default) {
            this.profile.browserEngine = new ChromeEngine_1.default(this.profile.browserEngine);
        }
        try {
            for (const Plugin of pluginClasses) {
                const config = pluginConfigs[Plugin.id];
                let plugin;
                // true shortcircuits and doesn't check shouldActivate
                if (config === true) {
                    plugin = new Plugin(this.profile);
                }
                else if (config === false || Plugin.shouldActivate?.(this.profile, config) === false) {
                    continue;
                }
                else {
                    plugin = new Plugin(this.profile, config);
                }
                this.instances.push(plugin);
                this.hook(plugin, false);
            }
        }
        catch (error) {
            this.onClose();
            throw error;
        }
        if (!this.profile.browserEngine && !this.instances.length) {
            try {
                this.profile.browserEngine = ChromeEngine_1.default.default();
            }
            catch {
                this.profile.logger?.warn('Default Chrome Browser could not be found', {
                    packageId: ChromeEngine_1.default.defaultPackageName,
                });
            }
        }
        this.trackConfigure(this.configure(this.profile));
    }
    /**
     * Resolves once every plugin's configure has finished, including an asynchronous one, so the
     * agent never starts a plugin before it is configured (#202). A configure that fails is logged.
     */
    async waitForConfigured() {
        // Keep pending hooks visible to every concurrent waiter, including late registrations.
        while (this.configuring.size) {
            const pending = [...this.configuring];
            await Promise.all(pending);
            for (const hook of pending)
                this.configuring.delete(hook);
        }
    }
    hook(hooksToAdd, runConfigure = true) {
        for (const name in this.hooksByName) {
            if (!(name in hooksToAdd)) {
                continue;
            }
            const hook = hooksToAdd[name];
            if (hook === undefined)
                continue;
            const callbackFn = hook.bind(hooksToAdd);
            this.hooksByName[name].push(callbackFn);
            if (runConfigure && name === 'configure' && !this.isStarted) {
                const result = callbackFn(this.profile);
                if (result && typeof result.then === 'function')
                    this.trackConfigure(result);
            }
        }
    }
    onClose() {
        for (const close of this.hooksByName.onClose.splice(0)) {
            try {
                close();
            }
            catch (error) {
                this.profile?.logger?.warn('Plugins.closeError', { error });
            }
        }
        this.instances.length = 0;
        // Release live references while allowing late readers of optional fields.
        this.profile = {};
    }
    addDomOverride(runOn, script, args, callback) {
        // delegate to first plugin implementing addDomOverride
        for (const plugin of this.instances) {
            if (plugin.addDomOverride?.(runOn, script, args, callback)) {
                return true;
            }
        }
        return false;
    }
    // INTERACTIONS
    async playInteractions(interactionGroups, runFn, helper) {
        if (this.hooksByName.playInteractions.length) {
            const playFn = this.hooksByName.playInteractions[this.hooksByName.playInteractions.length - 1];
            await playFn(interactionGroups, runFn, helper);
        }
        else {
            await Interactor_1.default.defaultPlayInteractions(interactionGroups, runFn);
        }
    }
    async adjustStartingMousePoint(point, helper) {
        for (const fn of this.hooksByName.adjustStartingMousePoint) {
            await fn(point, helper);
        }
    }
    // BROWSER EMULATORS
    async configure(profile) {
        // A synchronous throw must not skip later plugins, and an early rejection
        // must not release startup while another hook is still configuring.
        const results = await Promise.allSettled(this.hooksByName.configure.map(async (fn) => fn(profile)));
        const failure = results.find(result => result.status === 'rejected');
        if (failure)
            throw failure.reason;
    }
    async onNewBrowser(browser, launchArgs) {
        this.isStarted = true;
        await Promise.all(this.hooksByName.onNewBrowser.map(fn => fn(browser, launchArgs)));
    }
    async onNewPage(page) {
        await Promise.all(this.hooksByName.onNewPage.map(fn => fn(page)));
    }
    async onNewFrameProcess(frame) {
        await Promise.all(this.hooksByName.onNewFrameProcess.map(fn => fn(frame)));
    }
    async onNewWorker(worker) {
        await Promise.all(this.hooksByName.onNewWorker.map(fn => fn(worker)));
    }
    async onNewBrowserContext(context) {
        this.isStarted = true;
        await Promise.all(this.hooksByName.onNewBrowserContext.map(fn => fn(context)));
    }
    async onDevtoolsPanelAttached(devtoolsSession, targetInfo) {
        await Promise.all(this.hooksByName.onDevtoolsPanelAttached.map(fn => fn(devtoolsSession, targetInfo)));
    }
    async onDevtoolsPanelDetached(devtoolsSession) {
        await Promise.all(this.hooksByName.onDevtoolsPanelDetached.map(fn => fn(devtoolsSession)));
    }
    // NETWORK
    onDnsConfiguration(settings) {
        for (const fn of this.hooksByName.onDnsConfiguration)
            void fn(settings);
    }
    onTcpConfiguration(settings) {
        for (const fn of this.hooksByName.onTcpConfiguration)
            void fn(settings);
    }
    onTlsConfiguration(settings) {
        for (const fn of this.hooksByName.onTlsConfiguration)
            void fn(settings);
    }
    async onHttpAgentInitialized(agent) {
        await Promise.all(this.hooksByName.onHttpAgentInitialized.map(fn => fn(agent)));
    }
    async onHttp2SessionConnect(resource, settings) {
        await Promise.all(this.hooksByName.onHttp2SessionConnect.map(fn => fn(resource, settings)));
    }
    async shouldInterceptRequest(url, resourceTypeIfKnown, request) {
        for (const hook of this.hooksByName.shouldInterceptRequest) {
            const decision = await hook(url, resourceTypeIfKnown, request);
            if (decision)
                return decision;
        }
        return false;
    }
    async handleInterceptedRequest(url, type, request, response) {
        for (const fn of this.hooksByName.handleInterceptedRequest) {
            if (await fn(url, type, request, response)) {
                return true;
            }
        }
        return false;
    }
    async beforeHttpRequest(resource) {
        await Promise.all(this.hooksByName.beforeHttpRequest.map(fn => fn(resource)));
    }
    async beforeHttpRequestBody(resource) {
        for (const fn of this.hooksByName.beforeHttpRequestBody)
            await fn(resource);
    }
    async beforeHttpResponse(resource) {
        await Promise.all(this.hooksByName.beforeHttpResponse.map(fn => fn(resource)));
    }
    async beforeHttpResponseBody(resource) {
        for (const fn of this.hooksByName.beforeHttpResponseBody)
            await fn(resource);
    }
    async afterHttpResponse(resource) {
        await Promise.all(this.hooksByName.afterHttpResponse.map(fn => fn(resource)));
    }
    async websiteHasFirstPartyInteraction(url) {
        for (const fn of this.hooksByName.websiteHasFirstPartyInteraction)
            await fn(url);
    }
    trackConfigure(promise) {
        this.configuring.add(promise.then(() => undefined, error => {
            this.profile?.logger?.warn('Plugins.configureError', { error });
        }));
    }
}
exports.default = Plugins;
//# sourceMappingURL=Plugins.js.map