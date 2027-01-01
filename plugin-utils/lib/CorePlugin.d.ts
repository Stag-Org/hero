import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import ICorePlugin, { ISessionSummary } from '@stag-org/hero-interfaces/ICorePlugin';
import ICorePluginCreateOptions from '@stag-org/hero-interfaces/ICorePluginCreateOptions';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import ICorePlugins from '@stag-org/hero-interfaces/ICorePlugins';
export default class CorePlugin implements ICorePlugin {
    static id: string;
    static type: "CorePlugin";
    readonly id: string;
    readonly sessionSummary: ISessionSummary;
    protected readonly browserEngine?: IBrowserEngine;
    protected readonly plugins: ICorePlugins;
    protected readonly logger: IBoundLog;
    constructor({ emulationProfile, corePlugins, logger, sessionSummary }: ICorePluginCreateOptions);
}
