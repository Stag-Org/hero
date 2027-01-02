import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import ICorePlugin, {
  ICorePluginClass,
  IOnClientCommandMeta,
  ISessionSummary,
} from '@stag-org/hero-interfaces/ICorePlugin';
import requirePlugins from '@stag-org/hero-plugin-utils/lib/utils/requirePlugins';
import ICorePlugins from '@stag-org/hero-interfaces/ICorePlugins';
import { PluginTypes } from '@stag-org/hero-interfaces/IPluginTypes';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import Agent from '@stag-org/unblocked-agent/lib/Agent';
import { PluginConfigs } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import Core from '../index';

interface IOptionsCreate {
  dependencyMap?: IDependencyMap;
  corePluginPaths?: string[];
  getSessionSummary?: () => ISessionSummary;
  pluginConfigs?: PluginConfigs;
  dataDir?: string;
}

interface IDependencyMap {
  [clientPluginId: string]: string[];
}

export default class CorePlugins implements ICorePlugins {
  public get sessionSummary(): ISessionSummary {
    return this.getSessionSummary();
  }

  public get instances(): ICorePlugin[] {
    return Object.values(this.instanceById);
  }

  private instanceById: { [id: string]: ICorePlugin } = {};
  private readonly logger: IBoundLog;
  private agent: Agent;
  private getSessionSummary: () => ISessionSummary;
  private pluginConfigs: PluginConfigs;
  private readonly dataDir: string | undefined;

  constructor(
    agent: Agent,
    options: IOptionsCreate,
    private corePluginsById: { [id: string]: ICorePluginClass },
  ) {
    const { dependencyMap, corePluginPaths, getSessionSummary } = options;
    this.pluginConfigs = options.pluginConfigs ?? {};
    this.dataDir = options.dataDir;
    this.agent = agent;

    this.getSessionSummary = getSessionSummary ?? emptySessionSummary;

    this.logger = agent.logger.createChild(module);

    for (const plugin of Object.values(corePluginsById)) {
      this.use(plugin);
    }

    if (Core.allowDynamicPluginLoading) {
      if (corePluginPaths) {
        this.loadCorePluginPaths(corePluginPaths);
      }
      if (dependencyMap) {
        this.loadDependencies(dependencyMap);
      }
    } else {
      this.assertRequestedPluginsRegistered(corePluginPaths, dependencyMap);
    }
  }

  public cleanup(): void {
    this.getSessionSummary = emptySessionSummary;
    this.instanceById = {};
    // release the agent; nothing reads it after cleanup
    this.agent = null as unknown as Agent;
  }

  public configure(options: IEmulationProfile): void {
    this.instances.forEach(p => p.configure?.(options));
  }

  public async onPluginCommand(
    toPluginId: string,
    commandMeta: Pick<IOnClientCommandMeta, 'page' | 'frame'>,
    args: any[],
  ): Promise<any> {
    const plugin = this.instanceById[toPluginId];
    if (plugin && plugin.onClientCommand) {
      return await plugin.onClientCommand(
        {
          page: commandMeta.page,
          frame: commandMeta.frame,
        },
        ...args,
      );
    }
    throw new Error(`Plugin (${toPluginId}) is inactive or has no command handler`);
  }

  // ADDING PLUGINS TO THE STACK

  public use(CorePlugin: ICorePluginClass): void {
    if (this.instanceById[CorePlugin.id]) return;

    const config = this.pluginConfigs[CorePlugin.id];
    if (
      config === false ||
      (config !== true &&
        CorePlugin.shouldActivate?.(
          this.agent.emulationProfile,
          this.getSessionSummary(),
          config,
        ) === false)
    )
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

  private assertRequestedPluginsRegistered(
    corePluginPaths: string[] = [],
    dependencyMap: IDependencyMap = {},
  ): void {
    const howToRegister =
      'Register plugins where Core runs with HeroCore.use(Plugin), or, if every client that connects to this Core is trusted, set HeroCore.allowDynamicPluginLoading = true or ULX_ALLOW_DYNAMIC_PLUGIN_LOADING=true.';

    // A client sends the module name or path it loaded. Registered plugins are matched by id (a package's id is
    // normally its name), so a path that matches no id might still be registered under another id.
    for (const corePluginPath of corePluginPaths) {
      if (this.corePluginsById[corePluginPath]) continue;
      this.logger.warn('CorePlugins.NotLoadingClientRequestedPath', {
        corePluginPath,
        message: `This Hero Core does not load plugins by path for clients. ${howToRegister}`,
      });
    }

    const missing: string[] = [];
    for (const [clientPluginId, corePluginIds] of Object.entries(dependencyMap)) {
      for (const corePluginId of corePluginIds) {
        if (this.instanceById[corePluginId]) continue;
        if (this.corePluginsById[corePluginId])
          throw new Error(`Required plugin ${corePluginId} is inactive for ${clientPluginId}`);
        missing.push(`"${corePluginId}" (needed by client plugin "${clientPluginId}")`);
      }
    }
    if (!missing.length) return;

    throw new Error(
      `This Hero Core only loads the plugins registered on it. Not registered: ${missing.join(
        ', ',
      )}. ${howToRegister}`,
    );
  }

  private loadDependencies(dependencyMap: IDependencyMap): void {
    for (const [clientPluginId, corePluginIds] of Object.entries(dependencyMap)) {
      for (const corePluginId of corePluginIds) {
        if (this.instanceById[corePluginId]) continue;
        if (this.corePluginsById[corePluginId])
          throw new Error(`Required plugin ${corePluginId} is inactive for ${clientPluginId}`);
        this.logger.info(`Dynamically requiring ${corePluginId} requested by ${clientPluginId}`);
        const Plugin = requirePlugins<ICorePluginClass>(corePluginId, PluginTypes.CorePlugin).find(
          candidate => candidate.id === corePluginId,
        );
        if (!Plugin) throw new Error(`Could not find ${corePluginId}`);

        this.use(Plugin);
        if (!this.instanceById[corePluginId])
          throw new Error(`Required plugin ${corePluginId} is inactive for ${clientPluginId}`);
      }
    }
  }

  private loadCorePluginPaths(corePluginPaths: string[]): void {
    for (const corePluginPath of corePluginPaths) {
      if (this.corePluginsById[corePluginPath]) continue;
      const Plugins = requirePlugins<ICorePluginClass>(corePluginPath, PluginTypes.CorePlugin);
      Plugins.forEach(Plugin => this.use(Plugin));
    }
  }
}

function emptySessionSummary(): ISessionSummary {
  return { id: null, options: {} };
}
