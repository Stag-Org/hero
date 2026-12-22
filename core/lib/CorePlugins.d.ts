import ICorePlugin, { ICorePluginClass, IOnClientCommandMeta, ISessionSummary } from '@stag-org/hero-interfaces/ICorePlugin';
import ICorePlugins from '@stag-org/hero-interfaces/ICorePlugins';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import Agent from '@stag-org/unblocked-agent/lib/Agent';
import { PluginConfigs } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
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
    private corePluginsById;
    get sessionSummary(): ISessionSummary;
    get instances(): ICorePlugin[];
    private instanceById;
    private readonly logger;
    private agent;
    private getSessionSummary;
    private pluginConfigs;
    private readonly dataDir;
    constructor(agent: Agent, options: IOptionsCreate, corePluginsById: {
        [id: string]: ICorePluginClass;
    });
    cleanup(): void;
    configure(options: IEmulationProfile): void;
    onPluginCommand(toPluginId: string, commandMeta: Pick<IOnClientCommandMeta, 'page' | 'frame'>, args: any[]): Promise<any>;
    use(CorePlugin: ICorePluginClass): void;
    private assertRequestedPluginsRegistered;
    private loadDependencies;
    private loadCorePluginPaths;
}
export {};
