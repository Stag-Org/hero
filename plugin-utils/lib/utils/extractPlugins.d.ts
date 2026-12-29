import { IPluginClass } from '@stag-org/hero-interfaces/IPlugin';
import { IPluginType } from '@stag-org/hero-interfaces/IPluginTypes';
export default function extractPlugins<T = IPluginClass>(obj: any, pluginType?: IPluginType): T[];
