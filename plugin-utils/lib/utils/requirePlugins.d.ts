import { IPluginClass } from '@stag-org/hero-interfaces/IPlugin';
import { IPluginType } from '@stag-org/hero-interfaces/IPluginTypes';
export default function requirePlugins<T = IPluginClass>(path: string, pluginType?: IPluginType): T[];
