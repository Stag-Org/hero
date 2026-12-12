import type Hero from '@stag-org/hero';
import type Tab from '@stag-org/hero/lib/Tab';
import { ClientPlugin, CorePlugin } from '@stag-org/hero-plugin-utils';
import { IOnClientCommandMeta } from '@stag-org/hero-interfaces/ICorePlugin';
import { ISendToCoreFn } from '@stag-org/hero-interfaces/IClientPlugin';
export declare class EchoClientPlugin extends ClientPlugin {
    static readonly id = "echo-plugin";
    static coreDependencyIds: string[];
    onHero(hero: Hero, sendToCore: ISendToCoreFn): void;
    onTab(hero: Hero, tab: Tab, sendToCore: ISendToCoreFn): void;
    private echo;
}
export declare class EchoCorePlugin extends CorePlugin {
    static readonly id = "echo-plugin";
    onClientCommand({ page }: IOnClientCommandMeta, echo1: string, echo2: number, ...echoAny: any[]): Promise<any>;
}
type EchoPluginAdditions = {
    echo(echo1: string, echo2: number, ...echoAny: any[]): Promise<[string, number, ...any[]]>;
};
declare module '@stag-org/hero/lib/extendables' {
    interface Hero extends EchoPluginAdditions {
    }
    interface Tab extends EchoPluginAdditions {
    }
}
export {};
