import { ISendToCoreFn } from '@stag-org/hero-interfaces/IClientPlugin';
import ClientPlugin from '@stag-org/hero-plugin-utils/lib/ClientPlugin';
import type Hero from '@stag-org/hero';
import type Tab from '@stag-org/hero/lib/Tab';
import type FrameEnvironment from '@stag-org/hero/lib/FrameEnvironment';
export default class ExecuteJsClientPlugin extends ClientPlugin {
    static id: any;
    static coreDependencyIds: any[];
    onHero(hero: Hero, sendToCore: ISendToCoreFn): void;
    onTab(hero: Hero, tab: Tab, sendToCore: ISendToCoreFn): void;
    onFrameEnvironment(hero: Hero, frameEnvironment: FrameEnvironment, sendToCore: ISendToCoreFn): void;
    private executeJs;
}
