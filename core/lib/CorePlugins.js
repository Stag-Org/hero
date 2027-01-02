"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const requirePlugins_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/utils/requirePlugins"));
const IPluginTypes_1 = require("@stag-org/hero-interfaces/IPluginTypes");
const index_1 = __importDefault(require("../index"));
class CorePlugins {
    get sessionSummary() {
        return this.getSessionSummary();
    }
    get instances() {
        return Object.values(this.instanceById);
    }
    constructor(agent, options, corePluginsById) {
        this.corePluginsById = corePluginsById;
        this.instanceById = {};
        const { dependencyMap, corePluginPaths, getSessionSummary } = options;
        this.pluginConfigs = options.pluginConfigs ?? {};
        this.dataDir = options.dataDir;
        this.agent = agent;
        this.getSessionSummary = getSessionSummary ?? emptySessionSummary;
        this.logger = agent.logger.createChild(module);
        for (const plugin of Object.values(corePluginsById)) {
            this.use(plugin);
        }
        if (index_1.default.allowDynamicPluginLoading) {
            if (corePluginPaths) {
                this.loadCorePluginPaths(corePluginPaths);
            }
            if (dependencyMap) {
                this.loadDependencies(dependencyMap);
            }
        }
        else {
            this.assertRequestedPluginsRegistered(corePluginPaths, dependencyMap);
        }
    }
    cleanup() {
        this.getSessionSummary = emptySessionSummary;
        this.instanceById = {};
        // release the agent; nothing reads it after cleanup
        this.agent = null;
    }
    configure(options) {
        this.instances.forEach(p => p.configure?.(options));
    }
    async onPluginCommand(toPluginId, commandMeta, args) {
        const plugin = this.instanceById[toPluginId];
        if (plugin && plugin.onClientCommand) {
            return await plugin.onClientCommand({
                page: commandMeta.page,
                frame: commandMeta.frame,
            }, ...args);
        }
        throw new Error(`Plugin (${toPluginId}) is inactive or has no command handler`);
    }
    // ADDING PLUGINS TO THE STACK
    use(CorePlugin) {
        if (this.instanceById[CorePlugin.id])
            return;
        const config = this.pluginConfigs[CorePlugin.id];
        if (config === false ||
            (config !== true &&
                CorePlugin.shouldActivate?.(this.agent.emulationProfile, this.getSessionSummary(), config) === false))
            return;
        const plugins = this;
        const corePlugin = new CorePlugin({
            emulationProfile: this.agent.emulationProfile,
            logger: this.logger,
            corePlugins: this,
            // Plugins retain this object across resume. Resolve each field against
            // the active session, including the empty summary after close.
            sessionSummary: {
                get id() {
                    return plugins.sessionSummary.id;
                },
                get options() {
                    return plugins.sessionSummary.options;
                },
                get challenges() {
                    return plugins.sessionSummary.challenges;
                },
            },
            customConfig: typeof config === 'boolean' ? undefined : config,
            dataDir: this.dataDir,
        });
        this.instanceById[corePlugin.id] = corePlugin;
        this.agent.hook(corePlugin);
    }
    assertRequestedPluginsRegistered(corePluginPaths = [], dependencyMap = {}) {
        const howToRegister = 'Register plugins where Core runs with HeroCore.use(Plugin), or, if every client that connects to this Core is trusted, set HeroCore.allowDynamicPluginLoading = true or ULX_ALLOW_DYNAMIC_PLUGIN_LOADING=true.';
        // A client sends the module name or path it loaded. Registered plugins are matched by id (a package's id is
        // normally its name), so a path that matches no id might still be registered under another id.
        for (const corePluginPath of corePluginPaths) {
            if (this.corePluginsById[corePluginPath])
                continue;
            this.logger.warn('CorePlugins.NotLoadingClientRequestedPath', {
                corePluginPath,
                message: `This Hero Core does not load plugins by path for clients. ${howToRegister}`,
            });
        }
        const missing = [];
        for (const [clientPluginId, corePluginIds] of Object.entries(dependencyMap)) {
            for (const corePluginId of corePluginIds) {
                if (this.instanceById[corePluginId])
                    continue;
                if (this.corePluginsById[corePluginId])
                    throw new Error(`Required plugin ${corePluginId} is inactive for ${clientPluginId}`);
                missing.push(`"${corePluginId}" (needed by client plugin "${clientPluginId}")`);
            }
        }
        if (!missing.length)
            return;
        throw new Error(`This Hero Core only loads the plugins registered on it. Not registered: ${missing.join(', ')}. ${howToRegister}`);
    }
    loadDependencies(dependencyMap) {
        for (const [clientPluginId, corePluginIds] of Object.entries(dependencyMap)) {
            for (const corePluginId of corePluginIds) {
                if (this.instanceById[corePluginId])
                    continue;
                if (this.corePluginsById[corePluginId])
                    throw new Error(`Required plugin ${corePluginId} is inactive for ${clientPluginId}`);
                this.logger.info(`Dynamically requiring ${corePluginId} requested by ${clientPluginId}`);
                const Plugin = (0, requirePlugins_1.default)(corePluginId, IPluginTypes_1.PluginTypes.CorePlugin).find(candidate => candidate.id === corePluginId);
                if (!Plugin)
                    throw new Error(`Could not find ${corePluginId}`);
                this.use(Plugin);
                if (!this.instanceById[corePluginId])
                    throw new Error(`Required plugin ${corePluginId} is inactive for ${clientPluginId}`);
            }
        }
    }
    loadCorePluginPaths(corePluginPaths) {
        for (const corePluginPath of corePluginPaths) {
            if (this.corePluginsById[corePluginPath])
                continue;
            const Plugins = (0, requirePlugins_1.default)(corePluginPath, IPluginTypes_1.PluginTypes.CorePlugin);
            Plugins.forEach(Plugin => this.use(Plugin));
        }
    }
}
exports.default = CorePlugins;
function emptySessionSummary() {
    return { id: null, options: {} };
}
//# sourceMappingURL=CorePlugins.js.map